import { Fragment, useState, type ReactNode } from "react";
import {
  METHODE_RATIO_VARIANTE, REVISIONS_MESURE_VARIANTE, type ComparaisonEvaluee, type IntentionComparaison, type RevisionEtude,
} from "@parcours/domain-model";
import { Link } from "react-router-dom";
import { Icon } from "../../../components/Icon";
import { LOCALE, NOMBRES } from "../../../lib/i18n";
import { ApercuVariante, LegendeApercu } from "./ApercuVariante";
import type { ApercuRecu } from "./apercu-variantes";
import type { EtatLectureComparaison } from "./comparaison-client";
import { CriteresEtPoids, pourcentage, type EnregistrementEtude, type LectureCritere } from "./CriteresEtPoids";
import { MComparaison as M, MESSAGES_PERSISTANCE } from "./messages";
import { expliquerComparaison, type Explication } from "./explications-harmonie";
import { ContraintesDures, type LectureContrainte } from "./ContraintesDures";
import {
  contrainteDe, contraintesValides, criteresValides, mesurerConservees, ouvrirSaisie, revisionDesMesures, saisieModifiee, saisieValide,
  type SaisieCriteres,
} from "./saisie-criteres";
import { controlerVariantes, coucheDe, type CoucheMesurable, type LectureSources, type MesureRefusee, type ZoneChoisissable, type ZoneEtude, variantesActuelles } from "./variantes-client";
import { PiedEnregistrement, VariantesEtude } from "./VariantesEtude";
import { adresseAnalyse } from "./navigation";
import { SectionPliee } from "./SectionPliee";
import "./comparer-etude.css";

type VarianteEvaluee = ComparaisonEvaluee["variantes"][number];
type ProfilEvalue = ComparaisonEvaluee["profils"][number];
type Critere = IntentionComparaison["criteres"][number];
type Mesure = VarianteEvaluee["criteres"][number];
type Motif = keyof typeof M.motifs;

/** Sections d'où la saisie s'enregistre : un seul enregistrement les porte toutes. */
type SectionSaisie = "variantes" | "criteres" | "contraintes";

interface Colonne {
  scenario: RevisionEtude;
  emplacement: string;
  analyse: VarianteEvaluee | undefined;
}

const entier = new Intl.NumberFormat(NOMBRES);
/** Affiché sous translate="no" : la traduction n'y passe pas. */
const nombre = new Intl.NumberFormat(LOCALE, { maximumSignificantDigits: 17 });
const pourcentageLu = new Intl.NumberFormat(LOCALE, { style: "percent", maximumFractionDigits: 2 });
/** Séparateur décimal des nombres repris dans les champs, celui de la langue affichée. */
const SEPARATEUR = nombre.formatToParts(0.5).find(partie => partie.type === "decimal")?.value ?? ",";
const memesReferences = (a: RevisionEtude, b: RevisionEtude) => a.id === b.id && a.revision === b.revision;
const cleReference = (ref: RevisionEtude): string => JSON.stringify([ref.id, ref.revision]);

function texte(message: string, valeur: string): string {
  return message.replace("{0}", valeur);
}

function raison(motif: Motif): string {
  return M.motifs[motif];
}

/** Ce qui sépare un nombre du signe %, dans la langue affichée : « 25,00 % », « 25.00% ». */
const AVANT_POURCENT = pourcentageLu.formatToParts(0).find(partie => partie.type === "literal")?.value ?? "";
const avecUnite = (valeur: string, unite: string) => valeur + (unite === "%" ? AVANT_POURCENT : " ") + unite;

interface Quantite { valeur: number; unite: string; precision?: number | undefined }

/** Sa précision limite les décimales affichées ; la preuve scellée garde la valeur entière. `enTexte` : dans une phrase traduite. */
function formatDe({ precision }: Quantite): { format: Intl.NumberFormat; enTexte: Intl.NumberFormat; decimales: number } {
  if (!precision) return { format: nombre, enTexte: entier, decimales: 0 };
  const decimales = Math.min(20, Math.max(0, -Math.floor(Math.log10(precision))));
  const options = { minimumFractionDigits: decimales, maximumFractionDigits: decimales };
  return { decimales, format: new Intl.NumberFormat(LOCALE, options), enTexte: new Intl.NumberFormat(NOMBRES, options) };
}

function Valeur({ mesure }: { mesure: Quantite }) {
  const { valeur, unite, precision } = mesure;
  const { format, enTexte, decimales } = formatDe(mesure);
  if (!precision) return <span translate="no">{avecUnite(format.format(valeur), unite)}</span>;
  // La précision s'arrondit vers le haut : elle n'est jamais annoncée meilleure qu'elle n'est.
  const arrondie = Math.ceil(precision * 10 ** decimales) / 10 ** decimales;
  return <>
    <span translate="no">{avecUnite(format.format(valeur), unite)}</span>
    {/* L'écart d'un pourcentage se dit en points : « ± 0,04 % » se lirait comme une part de la valeur. */}
    <div>{unite === "%"
      ? texte(arrondie < 2 ? M.preuves.point : M.preuves.points, enTexte.format(arrondie))
      : texte(M.preuves.precision, `${enTexte.format(arrondie)} ${unite}`)}</div>
  </>;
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

/** Ce qui manque ou échoue vient en premier : le résumé se lit sans déplier, sur une ligne à 390 px. */
function resumePreuves(colonnes: Colonne[], criteres: readonly Critere[]): string {
  const mesures = colonnes.flatMap(colonne => criteres.map(critere => retrouverMesure(colonne, critere)));
  if (mesures.length === 0) return criteres.length === 0 ? M.aucunCritere : M.aucunScenario;
  const evaluees = mesures.filter(mesure => mesure?.etat === "evaluee").length;
  return comptes([[M.preuves.nonEvaluees, mesures.length - evaluees], [M.preuves.evaluees, evaluees]]);
}

function resumeSensibilite(sensibilite: ComparaisonEvaluee["sensibilite"] | undefined): string {
  if (sensibilite?.etat !== "evaluee") return M.sensibilite.resumeNonEvaluee;
  return [...new Set(sensibilite.paires.map(paire => M.sensibilite.changements[paire.changement]))].join(" · ");
}

/**
 * Le modèle classe une variante sans contrainte déclarée. L'écran ne dit une variante « admissible » dans aucun cas :
 * il dit seulement si les contraintes saisies sont respectées.
 */
function admissibilite(analyse: VarianteEvaluee | undefined, contraintesSaisies: boolean): string {
  if (!contraintesSaisies) return M.aucuneContrainte;
  if (analyse?.etat === "ecartee") return M.horsClassement;
  if (analyse?.etat !== "admissible" || !analyse.contraintes.length) return M.admissibiliteNonEvaluee;
  return analyse.contraintes.some(({ etat }) => etat === "satisfaite") ? M.contraintesRespectees : M.contraintesSansObjet;
}

function NomVariante({ colonne }: { colonne: Colonne }) {
  return colonne.analyse?.titre
    ? <span translate="no">{colonne.analyse.titre}</span>
    : <span>{texte(M.variante, colonne.emplacement)}</span>;
}

function Revision({ reference }: { reference: RevisionEtude }) {
  return <span>{texte(M.preuves.revision, reference.revision)}</span>;
}

/** Un critère nommé par la personne garde son nom ; les autres sont numérotés. */
function NomCritere({ critere, index }: { critere: Critere; index: number }) {
  return "intitule" in critere && critere.intitule
    ? <span translate="no">{critere.intitule}</span>
    : <span>{texte(M.preuves.critereSansTitre, entier.format(index + 1))}</span>;
}

function retrouverMesure(colonne: Colonne, critere: Critere): Mesure | undefined {
  return colonne.analyse?.criteres.find(c => {
    if (c.critereId !== critere.id) return false;
    const lue = "definition" in c ? c.definition : undefined;
    return lue === undefined || critere.definition === undefined
      ? lue === critere.definition : memesReferences(lue, critere.definition);
  });
}

/** Donnée lue, ou ce qui la remplace quand elle manque. */
function Declare({ valeur, sinon }: { valeur: string | null | undefined; sinon: string }) {
  return valeur ? <span translate="no">{valeur}</span> : <span>{sinon}</span>;
}

/** Ce qui fonde chaque mesure, par ses noms. Les identifiants et les empreintes restent dans l'export de l'étude. */
function BaseCommune({ colonnes, criteres, zones, zonesLimitees, couches }: {
  colonnes: Colonne[]; criteres: readonly Critere[];
  zones: readonly ZoneChoisissable[] | null; zonesLimitees: boolean; couches: readonly CoucheMesurable[];
}) {
  const elements = colonnes.flatMap(colonne => criteres.flatMap((critere, index) => {
    const mesure = retrouverMesure(colonne, critere);
    return mesure && "base" in mesure ? [{ colonne, mesure, index }] : [];
  }));
  return (
    <SectionPliee titre={M.preuves.baseDetail}
      resume={elements.length > 0 ? texte(M.preuves.resultatsQualifies, entier.format(elements.length)) : M.preuves.aucuneReference}>
      {elements.length === 0 && <p>{M.preuves.aucuneReference}</p>}
      {elements.map(({ colonne, mesure: { definition, base }, index }) => {
        const couche = coucheDe(definition, couches);
        // Seule cette méthode a un nom, un système de surface et une période que l'écran sait lire.
        const connue = base.methode.id === METHODE_RATIO_VARIANTE.id && REVISIONS_MESURE_VARIANTE.some(r => r === base.methode.revision);
        const periode = connue && base.periode?.revision !== "non-declaree" ? base.periode?.revision : undefined;
        const lignes: [libelle: string, valeur: ReactNode][] = [
          [M.preuves.base.zoneEtude, <>
            <Declare valeur={zones?.find(({ id }) => id === base.perimetre.id)?.nom} sinon={zonesLimitees ? M.preuves.zoneHorsListe : M.preuves.nomIndisponible} />,{" "}
            <Revision reference={base.perimetre} />
          </>],
          [M.preuves.base.methode, <>
            <span>{connue ? M.mesure.partCouverte : M.preuves.nomIndisponible}</span>, <Revision reference={base.methode} />
          </>],
          [M.preuves.base.surfaces, base.repere.id === "EPSG:6933"
            ? <><span>{M.preuves.projectionEquivalente}</span> <span translate="no">(EPSG:6933)</span></> : M.preuves.nomIndisponible],
          [M.preuves.base.couche, <Declare valeur={couche && `${couche.titre} · ${couche.libelle}`} sinon={M.preuves.nomIndisponible} />],
          // Une couche hors du catalogue n'a pas une source « non déclarée » : son nom n'est plus lisible.
          [M.preuves.base.source, <Declare valeur={couche?.source} sinon={couche ? M.preuves.nonDeclare : M.preuves.nomIndisponible} />],
          [M.preuves.base.licence, <Declare valeur={couche?.licence} sinon={couche ? M.preuves.nonDeclare : M.preuves.nomIndisponible} />],
          [M.preuves.base.periode, <Declare valeur={periode} sinon={M.preuves.nonDeclare} />],
          [M.preuves.base.resolution,
            <Declare valeur={base.resolution && `${nombre.format(base.resolution.pas)} ${base.resolution.unite}`} sinon={M.preuves.nonDeclare} />],
          [M.preuves.base.couverture, <span translate="no">{pourcentageLu.format(base.couverture.proportion)}</span>],
        ];
        return (
          <section key={colonne.emplacement + index} className="as-comparaison-provenance">
            <h3><NomVariante colonne={colonne} /> <small><NomCritere critere={criteres[index]!} index={index} /></small></h3>
            <dl>{lignes.map(([libelle, valeur]) => <Fragment key={libelle}><dt>{libelle}</dt><dd>{valeur}</dd></Fragment>)}</dl>
          </section>
        );
      })}
    </SectionPliee>
  );
}

function Matrice({ colonnes, criteres }: { colonnes: Colonne[]; criteres: readonly Critere[] }) {
  const precisions = colonnes.some(colonne => colonne.analyse?.criteres.some(c => "precision" in c && c.precision));
  return <>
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
                <th scope="row"><NomCritere critere={critere} index={index} /></th>
                {mesures.map((mesure, i) => <td key={colonnes[i]!.emplacement}>
                  <b className="as-comparaison-etiquette" aria-hidden="true"><NomVariante colonne={colonnes[i]!} /></b>
                  {mesure && "valeur" in mesure && <Valeur mesure={mesure} />}
                  <div>{mesure?.etat === "evaluee"
                    ? texte(M.preuves.normalisee, pourcentage(mesure.normalisee)) : M.nonEvalue}</div>
                </td>)}
                <td className="as-comparaison-motifs">{mesures.map((mesure, i) => mesure?.etat === "evaluee" ? null : (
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
    {precisions && <p>{M.preuves.egalite}</p>}
  </>;
}

type ContrainteEvaluee = VarianteEvaluee["contraintes"][number];
type SeuilDeclare = { definition: RevisionEtude; comparateur: "<=" | ">="; seuil: number };

/** Contraintes de seuil de la révision lue, par identifiant. */
function seuilsDe(contraintes: IntentionComparaison["contraintes"]): ReadonlyMap<string, SeuilDeclare> {
  return new Map(contraintes.flatMap(({ id, definition, controle }) => {
    if (controle.type !== "seuil") return [];
    const { comparateur, seuil } = controle;
    return comparateur === "<=" || comparateur === ">=" ? [[id, { definition, comparateur, seuil }] as const] : [];
  }));
}

/** Mesures qui écartent la variante ou suspendent son classement : la carte les montre sans déplier la section. */
function mesuresDecisives(
  analyse: VarianteEvaluee | undefined, seuils: ReadonlyMap<string, SeuilDeclare>, couches: readonly CoucheMesurable[],
): ReactNode[] {
  const controles: readonly ContrainteEvaluee[] = analyse?.contraintes ?? [];
  const decisif = analyse?.etat === "ecartee" ? "echouee" : "non_evaluee";
  return controles.flatMap((controle, index) => {
    const declare = seuils.get(controle.contrainteId);
    if (!declare || controle.etat !== decisif || !("valeur" in controle)) return [];
    const nom = coucheDe(declare.definition, couches)?.titre ?? texte(M.contraintes.sansTitre, entier.format(index + 1));
    // Le comparateur est un texte à part, sans le seuil : la traduction ne dépend pas de la longueur du nombre.
    return [<>
      <span translate="no">{nom} : {avecUnite(formatDe(controle).format.format(controle.valeur), controle.unite)}</span>,{" "}
      <span>{M.contraintes.bornes[declare.comparateur]}</span>{" "}
      <span translate="no">{avecUnite(nombre.format(declare.seuil), "%")}</span>
    </>];
  });
}

/** Une comparaison scellée ne se recalcule pas : l'écran dit seulement que sa zone a changé depuis. */
function changementDepuis(zone: RevisionEtude, zones: readonly ZoneChoisissable[] | null): "revisee" | "retiree" | null {
  if (!zones || !/^\d+$/.test(zone.revision)) return null;
  const courante = zones.find(({ id }) => id === zone.id);
  if (!courante) return "retiree";
  return String(courante.revision) === zone.revision ? null : "revisee";
}

function Cartes({ colonnes, profil, choisies, zones, reprise, contraintesSaisies, reglementRemplace, seuils, couches, apercu }: {
  colonnes: Colonne[];
  apercu: ApercuRecu;
  /** La révision lue porte au moins une contrainte dure. */
  contraintesSaisies: boolean;
  /** Une clause de la révision lue vient d'un règlement remplacé depuis. */
  reglementRemplace: boolean;
  seuils: ReadonlyMap<string, SeuilDeclare>;
  couches: readonly CoucheMesurable[];
  profil: ProfilEvalue | undefined;
  /** Variantes choisies et pas encore enregistrées, ou `null`. */
  choisies: number | null;
  /** « Comparer avec la zone actuelle », quand ce geste est possible. */
  reprise: ReactNode;
  /** Zones courantes du compte, ou `null` tant qu'elles ne sont pas lues. */
  zones: readonly ZoneChoisissable[] | null;
}) {
  const enAttente = choisies === null ? null
    : choisies === 1 ? M.varianteNonEnregistree : texte(M.variantesNonEnregistrees, entier.format(choisies));
  if (!colonnes.length) return <p className="as-comparaison-vide">{enAttente ?? M.aucunScenario}</p>;

  return <>
  {enAttente && <p>{enAttente}</p>}
  {apercu && apercu !== "lecture" && apercu.etat === "dessine" && apercu.variantes.some(({ etat }) => etat === "dessinee") && <LegendeApercu apercu={apercu} />}
  <div id="scores-comparaison" tabIndex={-1} className="as-comparaison-cartes" aria-label={M.variantes} role="group" data-testid="studio05-comparer-scores">
    {colonnes.map(colonne => {
      const { analyse, emplacement, scenario } = colonne;
      const score = profil?.scores.find(ligne => memesReferences(ligne.scenario, scenario));
      const position = profil?.classement.find(ligne => ligne.scenarios.some(s => memesReferences(s, scenario)));
      const motif = analyse && analyse.etat !== "admissible" ? analyse.motif : undefined;
      // Une variante déjà refusée pour sa révision à l'enregistrement porte son propre motif.
      const changement = motif === "revision_incompatible" ? null : changementDepuis(scenario, zones);
      return (
        <article className="as-comparaison-carte" key={cleReference(scenario)}>
          <ApercuVariante apercu={apercu} scenario={scenario} nom={analyse?.titre ?? texte(M.variante, emplacement)} />
          <div className="as-comparaison-corps">
            <h2>
              {analyse?.titre && <span className="as-comparaison-lettre" aria-hidden="true">{emplacement}</span>}
              <NomVariante colonne={colonne} />
            </h2>
            {reglementRemplace && <p><strong>{M.reglementChange}</strong></p>}
            <p>{admissibilite(analyse, contraintesSaisies)}</p>
            {motif && motif !== "contrainte_echouee" && <p>{motif === "revision_incompatible" ? M.zoneRevisee : raison(motif)}</p>}
            {mesuresDecisives(analyse, seuils, couches).map((ligne, i) => <p key={i}>{ligne}</p>)}
            {score?.etat === "evaluee" && <p>{texte(M.score, pourcentage(score.score))}</p>}
            {score?.etat === "non_evaluee" && score.motif !== motif && <p>{raison(score.motif)}</p>}
            {position && <p>{texte(position.scenarios.length > 1 ? M.rangEgalite : M.rang, entier.format(position.rang))}</p>}
            {changement && <p>{texte(changement === "revisee" ? M.zoneReviseeDepuis : M.zoneRetiree, scenario.revision)}</p>}
          </div>
        </article>
      );
    })}
  </div>
  {reprise}
  </>;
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
              <dt><NomCritere critere={criteres[index]!} index={index} /></dt>
              <dd>{texte(M.sensibilite.ecartInitial, pourcentage(contribution.ecartInitial))}</dd>
              <dd>{texte(M.sensibilite.ecartVarie, pourcentage(contribution.ecartVarie))}</dd>
            </div>];
          })}
        </dl>
      </li>
    ))}
  </ul>;
}

/** STU-218 : chaque phrase reprend un résultat affiché et mène à lui ; sans résultat, la section le dit. */
function Harmonie({ explications, colonnes, criteres }: {
  explications: readonly Explication[]; colonnes: Colonne[]; criteres: readonly Critere[];
}) {
  if (!explications.length) return <p>{M.harmonie.aucun}</p>;
  return <>
    <ul className="as-comparaison-harmonie">
      {explications.map((e, i) => {
        const index = e.genre === "critere" ? criteres.findIndex(c => c.id === e.critereId) : -1;
        return <li key={i} data-explication={e.genre}>
          <strong>{e.scenarios.map((scenario, n) => {
            const colonne = colonnes.find(c => memesReferences(c.scenario, scenario));
            return colonne && <Fragment key={cleReference(scenario)}>{n > 0 && " · "}<NomVariante colonne={colonne} /></Fragment>;
          })}</strong>
          <p>{e.genre === "rang" ? e.score === null ? M.harmonie.rangEgalite : texte(M.harmonie.rang, pourcentage(e.score))
            : e.genre === "critere" ? <><span>{M.harmonie.critereAvant}</span>{" "}<b>{criteres[index] && <NomCritere critere={criteres[index]} index={index} />}</b>.{" "}
              <span>{texte(M.harmonie.critereEcart, pourcentage(e.ecart))}</span></>
            : e.genre === "sensibilite" ? M.harmonie.changements[e.changement]
            : e.genre === "ecartee" ? M.harmonie.ecartee
            : <><span>{M.harmonie.nonClassee}</span>{" "}<span>{raison(e.motif)}</span></>}</p>
          <a href={`#${e.source}-comparaison`} onClick={() => allerA(`${e.source}-comparaison`)}>{M.harmonie.liens[e.source]}</a>
        </li>;
      })}
    </ul>
    <p>{M.harmonie.limites}</p>
  </>;
}

/** Pour chaque critère de la révision lue : évalué partout ou non, et les valeurs qualifiées de ses variantes. */
function lireCriteres(
  colonnes: Colonne[], criteres: readonly Critere[], refus: readonly MesureRefusee[],
): Map<string, LectureCritere> {
  return new Map(criteres.map(critere => {
    const mesures = colonnes.map(colonne => ({ colonne, mesure: retrouverMesure(colonne, critere) }));
    return [critere.id, {
      evalue: mesures.length > 0 && mesures.every(({ mesure }) => mesure?.etat === "evaluee"),
      valeurs: mesures.flatMap(({ colonne, mesure }) => mesure && "valeur" in mesure
        ? [<><NomVariante colonne={colonne} />{" "}<Valeur mesure={mesure} /></>] : []),
      refus: refus.filter(({ critereId }) => critereId === critere.id).flatMap(({ entrees: { variante }, motif }) => {
        const colonne = colonnes.find(({ scenario }) => memesReferences(scenario, { id: variante.id, revision: String(variante.revision) }));
        return colonne ? [<><NomVariante colonne={colonne} />{" "}<span>{motif}</span></>] : [];
      }),
      couverte: mesures.some(({ mesure }) => mesure !== undefined && "base" in mesure && mesure.base.couverture.proportion === 1),
    }];
  }));
}

/** Pour chaque contrainte de la révision lue, son état et sa mesure sur chaque variante. */
function lireContraintes(
  colonnes: Colonne[], contraintes: IntentionComparaison["contraintes"], refus: readonly MesureRefusee[],
  zones: readonly ZoneChoisissable[] | null,
): Map<string, LectureContrainte> {
  return new Map(contraintes.map(({ id }) => {
    const lues = colonnes.flatMap(colonne => {
      const controle = colonne.analyse?.contraintes.find(({ contrainteId }) => contrainteId === id);
      return controle ? [{ colonne, controle }] : [];
    });
    return [id, {
      etats: lues.map(({ controle }) => controle.etat),
      changees: lues.map(({ colonne }) => changementDepuis(colonne.scenario, zones) !== null),
      couverte: lues.some(({ controle }) => "valeur" in controle),
      resultats: lues.map(({ colonne, controle }) => {
        const refusee = refus.find(({ contrainteId, entrees: { variante } }) => contrainteId === id
          && memesReferences(colonne.scenario, { id: variante.id, revision: String(variante.revision) }));
        return <>
          <b><span aria-hidden="true">{colonne.emplacement} · </span><NomVariante colonne={colonne} /></b>
          <div>{controle.etat === "non_evaluee"
            ? <>{M.contraintes.nonEvaluee}. <span>{refusee?.motif ?? raison(controle.motif)}</span></> : M.controle[controle.etat]}</div>
          {"valeur" in controle && <Valeur mesure={controle} />}
        </>;
      }),
    }];
  }));
}

export function ComparerEtude({ lecture, historique = false, revisionLue, saisie, modifierCriteres, enregistrement, enregistrer, enregistrerSaisie,
  zoneEtude, sources, relireSources, refus, mesuresManquantes, adresseCadrer, apercu }: {
  lecture: EtatLectureComparaison;
  /** Géométries de la révision lue, dans un cadre commun ; `null` si elles ne sont pas lisibles. */
  apercu: ApercuRecu;
  historique?: boolean;
  /** Révision relue quand elle diffère de celle du brouillon ouvert. */
  revisionLue?: number;
  /** Critères en cours de saisie ; `null` tant que la révision lue n'est pas modifiée. */
  saisie: SaisieCriteres | null;
  modifierCriteres: (saisie: SaisieCriteres | null) => void;
  enregistrement: EnregistrementEtude;
  enregistrer: () => void;
  /** Enregistre aussitôt cette saisie dans une nouvelle révision. */
  enregistrerSaisie: (saisie: SaisieCriteres) => void;
  zoneEtude: ZoneEtude | null;
  sources: LectureSources;
  relireSources: () => void;
  refus: readonly MesureRefusee[];
  /** Des critères reliés à une couche attendent leur mesure sur la révision lue. */
  mesuresManquantes: boolean;
  adresseCadrer: string;
}) {
  // La révision créée est relue : la section d'où l'on enregistre reste ouverte et le confirme.
  const [enregistre, setEnregistre] = useState<SectionSaisie | null>(null);
  const sceau = lecture.etat === "scellee" ? lecture.sceau : undefined;
  const reglementsRemplaces = lecture.etat === "scellee" ? lecture.reglementsRemplaces : [];
  const criteres = sceau?.intention.criteres ?? [];
  const evaluation = sceau?.evaluation;
  const colonnes: Colonne[] = (sceau?.intention.variantes ?? []).map(({ definition, scenario }, index) => ({
    scenario, emplacement: String.fromCharCode("A".charCodeAt(0) + index),
    analyse: evaluation?.variantes.find(v => memesReferences(v.scenario, scenario) && memesReferences(v.definition, definition)),
  }));
  const [profilPrincipal] = sceau?.intention.profils ?? [];
  const resultats = evaluation?.variantes.some(v => v.criteres.some(c => "base" in c));
  const classe = evaluation?.profils.some(profil => profil.classement.length) ?? false;
  const courante = saisie ?? ouvrirSaisie(sceau?.intention ?? null, SEPARATEUR);
  const modifiee = saisieModifiee(courante);
  // Une contrainte en cours de saisie ne change rien aux critères déjà lus.
  const criteresModifies = saisieModifiee({ ...courante, contraintes: ouvrirSaisie(courante.base, SEPARATEUR).contraintes });
  const zones = sources.etat === "prete" ? sources.sources.zones : null;
  const zonesLimitees = sources.etat === "prete" && sources.sources.zonesLimitees === true;
  const couches = sources.etat === "prete" ? sources.sources.couches : [];
  // Une saisie qui mesure les contours gardés le fait pour tous ses critères, y compris ceux qu'on ajoute ensuite.
  const conservees = revisionDesMesures(courante) !== "1";
  const methodes = sources.etat === "prete" ? sources.sources.methodes : [];
  const modifierSaisie = (suivante: SaisieCriteres | null) =>
    modifierCriteres(suivante && conservees ? mesurerConservees(suivante, methodes) ?? suivante : suivante);
  const avecConservees = conservees ? null : mesurerConservees(courante, methodes);
  const erreursVariantes = controlerVariantes(courante.variantes, zones, refus, zoneEtude, conservees);
  const variantesValides = erreursVariantes.every(erreur => erreur === null);
  const choisies = courante.variantes.filter(variante => variante !== null);
  const variantesModifiees = JSON.stringify(choisies) !== JSON.stringify(courante.base?.variantes ?? []);
  // La zone d'étude d'une comparaison est celle que ses preuves citent.
  const perimetreLu = colonnes.flatMap(colonne => colonne.analyse?.criteres ?? []).find(c => "base" in c)?.base.perimetre
    ?? colonnes.flatMap(colonne => colonne.analyse?.contraintes ?? []).find(c => "valeur" in c)?.portee;
  // Une contrainte changée depuis la révision lue n'a plus de lecture.
  const declarees = sceau?.intention.contraintes ?? [];
  const inchangees = declarees.filter(contrainte => courante.contraintes.some(ligne =>
    ligne.id === contrainte.id && !ligne.retire && JSON.stringify(contrainteDe(ligne)) === JSON.stringify(contrainte)));
  const perimetreRevise = perimetreLu && changementDepuis(perimetreLu, zones) === "revisee" ? perimetreLu : null;
  // Le geste n'est offert que s'il suffit : aucune autre saisie en cours, aucune autre variante à corriger.
  const actuelles = modifiee || !saisieValide(courante) || perimetreRevise ? null
    : variantesActuelles(courante.variantes, erreursVariantes, zones);
  const pied = (section: SectionSaisie) => {
    const statut = enregistrement.occupe ? MESSAGES_PERSISTANCE.operation
      : modifiee && !variantesValides ? M.choixVariantes.corriger
      : modifiee && !criteresValides(courante) ? M.criteres.corriger
      : modifiee && !contraintesValides(courante) ? M.contraintes.corriger
      : modifiee ? enregistrement.message ?? M.criteres.nonEnregistre
      : mesuresManquantes ? M.mesure.manquantes
      : enregistre === section ? MESSAGES_PERSISTANCE.enregistre
      : { variantes: M.choixVariantes, criteres: M.criteres, contraintes: M.contraintes }[section].inchange;
    return <PiedEnregistrement statut={statut} modifiee={modifiee} occupe={enregistrement.occupe}
      pret={(modifiee ? variantesValides && saisieValide(courante) : mesuresManquantes) && !enregistrement.bloque}
      revenir={() => modifierCriteres(null)} enregistrer={() => { setEnregistre(section); enregistrer(); }} />;
  };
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
      {lecture.etat === "occultee" && <p role="status">{{
        droit_indisponible: M.droitsIndisponibles, zone_modifiee: M.zoneModifiee, zone_indisponible: M.zoneIndisponible, site_modifie: M.siteModifie,
      }[lecture.motif]}</p>}
      {(lecture.etat === "occultee" && (lecture.motif === "zone_modifiee" || lecture.motif === "site_modifie")) && (
        <p><Link to={adresseAnalyse("analyser")} className="as-lien-suite"><span>{M.ouvrirAnalyser}</span><Icon name="arrow-right" size={16} /></Link></p>
      )}
      {lecture.etat === "chargement" && <p role="status">{M.chargement}</p>}
      {lecture.etat === "erreur" && <p role="alert">{M.erreurLecture}</p>}
      {visible && <>
        <Cartes colonnes={colonnes} apercu={apercu} profil={evaluation?.profils.find(p => p.id === profilPrincipal?.id)}
          reprise={actuelles && !historique && <button type="button" className="as-comparaison-reprise"
            disabled={enregistrement.occupe || enregistrement.bloque}
            onClick={() => enregistrerSaisie({ ...courante, variantes: actuelles.variantes })}>
            {actuelles.revisees > 1 ? M.comparerActuelles : M.comparerActuelle}
          </button>}
          contraintesSaisies={declarees.length > 0} reglementRemplace={reglementsRemplaces.length > 0} seuils={seuilsDe(declarees)} couches={couches}
          zones={zones} choisies={variantesModifiees ? choisies.length || null : null} />
        {perimetreRevise && <p>{texte(M.zoneEtudeRevisee, perimetreRevise.revision)}</p>}
        <div className="as-sections-pliees">
          <VariantesEtude variantes={courante.variantes} erreurs={erreursVariantes} zoneEtude={zoneEtude}
            lecture={sources} relire={relireSources} lectureSeule={historique} ouverte={enregistre === "variantes"}
            adresseCadrer={adresseCadrer} modifier={variantes => modifierSaisie({ ...courante, variantes })}
            mesurerConservees={avecConservees && (() => modifierCriteres(avecConservees))}
            pied={(modifiee || courante.variantes.length > 0) && pied("variantes")} />
          <CriteresEtPoids saisie={courante} modifiee={criteresModifies}
            lectures={lireCriteres(colonnes, criteres, refus)} lectureSeule={historique}
            sources={sources} relire={relireSources} modifier={modifierSaisie}
            ouverte={enregistre === "criteres"} pied={pied("criteres")} />
          <section id="preuves-comparaison" tabIndex={-1} className="as-sections-pliees" aria-label={M.preuves.titre}>
            <SectionPliee titre={M.preuves.titre} resume={resultats ? resumePreuves(colonnes, criteres) : M.preuves.resumeBaseAbsente}>
              {!resultats && <p>{M.preuves.baseAbsente}</p>}
              {criteres.length === 0 && <p>{M.aucunCritere}</p>}
              {criteres.length > 0 && colonnes.length > 0 && <Matrice colonnes={colonnes} criteres={criteres} />}
            </SectionPliee>
            <BaseCommune colonnes={colonnes} criteres={criteres} zones={zones} zonesLimitees={zonesLimitees} couches={couches} />
            <div id="contraintes-comparaison" tabIndex={-1}><ContraintesDures saisie={courante} zoneEtude={zoneEtude} enregistrees={declarees} reglementsRemplaces={reglementsRemplaces}
              variantes={courante.variantes.flatMap((variante, index) => variante ? [{
                scenario: variante.scenario, emplacement: String.fromCharCode("A".charCodeAt(0) + index),
                nom: zones?.find(({ id }) => id === variante.scenario.id)?.nom ?? null,
                controles: colonnes.find(({ scenario }) => scenario.id === variante.scenario.id)?.analyse?.contraintes ?? [],
                changee: changementDepuis(variante.scenario, zones) !== null,
              }] : [])} lectures={lireContraintes(colonnes, inchangees, refus, zones)} lectureSeule={historique}
              sources={sources} relire={relireSources} modifier={modifierSaisie} ouverte={enregistre === "contraintes"}
              pied={(modifiee || courante.contraintes.length > 0) && pied("contraintes")} /></div>
          </section>
          <div id="sensibilite-comparaison" tabIndex={-1}>
            <SectionPliee titre={M.sensibilite.titre} resume={resumeSensibilite(evaluation?.sensibilite)}>
              <p>{M.sensibilite.aide}</p>
              <Sensibilite sensibilite={evaluation?.sensibilite} colonnes={colonnes} criteres={criteres} />
            </SectionPliee>
          </div>
          <SectionPliee titre={M.harmonie.titre} resume={classe ? M.harmonie.resume : M.harmonie.resumeNonEvalue}>
            <Harmonie explications={expliquerComparaison(evaluation, profilPrincipal?.id)} colonnes={colonnes} criteres={criteres} />
          </SectionPliee>
        </div>
      </>}
    </div>
  );
}
