import { MOTIF_AVIS_MAX, type AvisSigne, type ComparaisonEvaluee, type IntentionComparaison, type RevisionEtude } from "@parcours/domain-model";
import { useEffect, useId, useState } from "react";
import { LOCALE } from "../../../lib/i18n";
import {
  lireContraintes, lireCouchesDocumentaires, motifRefusContraintes, type Constat, type CoucheDocumentaire, type LectureContraintes,
} from "./contraintes-client";
import { MComparaison } from "./messages";
import { MESSAGES_CONTRAINTES } from "./messages-contraintes";
import { avisDe, avisPerime, controleValable, definitionDeClause, motifManquant, saisirAvis, signatureDe, type AvisSaisi } from "./saisie-clause";
import { controlerContrainte, type LigneContrainte } from "./saisie-criteres";
import type { ZoneEtude } from "./variantes-client";

const M = MComparaison.contraintes;
type ControleLu = ComparaisonEvaluee["variantes"][number]["contraintes"][number];

/** Variante choisie dans la saisie, avec ce que la révision lue sait d'elle pour chaque contrainte. */
export interface VarianteClause {
  scenario: RevisionEtude;
  emplacement: string;
  nom: string | null;
  controles: readonly ControleLu[];
  /** La variante a été modifiée ou retirée depuis cette révision. */
  changee: boolean;
}
export type LectureCouchesDocumentaires = { etat: "chargement" | "erreur" } | { etat: "prete"; couches: readonly CoucheDocumentaire[] };
type LectureClauses = { cle: string } & ({ etat: "lue"; valeur: LectureContraintes } | { etat: "refus"; motif: string });

/** Dates à la suisse, comme dans les autres panneaux de l’étude. */
const DATES = LOCALE === "en-GB" ? "en-GB" : "fr-CH";
const jour = new Intl.DateTimeFormat(DATES, { timeZone: "UTC", day: "2-digit", month: "2-digit", year: "numeric" });
const jourSuisse = new Intl.DateTimeFormat(DATES, { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric" });
const dateLue = (date: string) => jour.format(new Date(date + "T00:00:00Z"));
/** Jour courant en Suisse, au format d'un champ date. */
export const aujourdhui = (): string => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(new Date());

const nomDe = ({ document, repere }: Constat) => `${document}, ${repere}`;

/** Couches documentaires publiées, lues seulement quand une contrainte porte une clause. */
export function useCouchesDocumentaires(actif: boolean): { lecture: LectureCouchesDocumentaires; relire: () => void } {
  const [lecture, setLecture] = useState<LectureCouchesDocumentaires>({ etat: "chargement" });
  const [essai, setEssai] = useState(0);
  useEffect(() => {
    if (!actif) return;
    const controleur = new AbortController();
    setLecture({ etat: "chargement" });
    void lireCouchesDocumentaires(controleur.signal).then(couches => {
      if (!controleur.signal.aborted) setLecture({ etat: "prete", couches });
    }, () => {
      if (!controleur.signal.aborted) setLecture({ etat: "erreur" });
    });
    return () => controleur.abort();
  }, [actif, essai]);
  return { lecture, relire: () => setEssai(n => n + 1) };
}

/** Le catalogue lu ne publie plus la version de la clause choisie. */
export const reglementRemplace = ({ clause }: LigneContrainte, couches: LectureCouchesDocumentaires): boolean =>
  couches.etat === "prete" && !!clause?.couche && !couches.couches.some(({ id }) => id === clause.couche);

/** Clauses qui touchent la zone d'étude à la date d'examen. La dernière demande seule est retenue. */
function useClauses(zone: ZoneEtude | null, { clause }: LigneContrainte): { lecture: LectureClauses | null; attendue: boolean } {
  const [lecture, setLecture] = useState<LectureClauses | null>(null);
  const demande = zone && clause?.couche && clause.date
    ? { zone: zone.id, revision: String(zone.revision), couche: clause.couche, version: clause.version, famille: "regles" as const, date: clause.date } : null;
  const cle = demande && JSON.stringify(demande);
  useEffect(() => {
    if (!cle) return;
    const controleur = new AbortController();
    void lireContraintes(JSON.parse(cle) as NonNullable<typeof demande>, controleur.signal).then(valeur => {
      if (!controleur.signal.aborted) setLecture({ cle, etat: "lue", valeur });
    }, (erreur: unknown) => {
      if (!controleur.signal.aborted) setLecture({ cle, etat: "refus", motif: motifRefusContraintes(erreur) });
    });
    return () => controleur.abort();
  }, [cle]);
  return { lecture: lecture?.cle === cle ? lecture : null, attendue: cle !== null };
}

function Signature({ avis }: { avis: AvisSigne }) {
  return <p>
    {avis.nom ? <><span>{M.avisDe}</span> <span translate="no">{avis.nom}</span></> : <span>{M.avisSansNom}</span>}
    <span translate="no">, {jourSuisse.format(new Date(avis.le))}</span>
  </p>;
}

/** Texte de la personne ou de la source, entre les guillemets de la langue affichée. */
const Cite = ({ texte }: { texte: string }) => <p translate="no">{LOCALE === "en-GB" ? `“${texte}”` : `«\u00a0${texte}\u00a0»`}</p>;

function DetailClause({ constat, couche }: { constat: Constat; couche: CoucheDocumentaire | undefined }) {
  return <div className="as-critere-large as-clause">
    <b translate="no">{nomDe(constat)}</b>
    <Cite texte={constat.constat} />
    <dl>
      <div><dt>{MESSAGES_CONTRAINTES.juridiction}</dt><dd translate="no">{constat.juridiction}</dd></div>
      <div><dt>{M.validite}</dt><dd>{constat.fin
        ? M.validiteBornee.replace("{0}", dateLue(constat.debut)).replace("{1}", dateLue(constat.fin))
        : M.validiteSansFin.replace("{0}", dateLue(constat.debut))}</dd></div>
      {couche && <div><dt>{MESSAGES_CONTRAINTES.source}</dt><dd translate="no">{couche.titre}, {couche.libelle}</dd></div>}
    </dl>
  </div>;
}

function VarianteDevantClause({ ligne, variante, enregistree, remplacee, lectureSeule, changer }: {
  ligne: LigneContrainte;
  variante: VarianteClause;
  enregistree: IntentionComparaison["contraintes"][number] | undefined;
  /** Une version plus récente du règlement est publiée, ou celle-ci est retirée. */
  remplacee: boolean;
  lectureSeule: boolean;
  changer: (ligne: LigneContrainte) => void;
}) {
  const id = useId();
  const [reprise, setReprise] = useState(false);
  const { clause, definition } = ligne;
  if (!clause) return null;
  const { scenario, emplacement, nom, controles } = variante;
  const lu = controles.find(({ contrainteId }) => contrainteId === ligne.id);
  const controle = controleValable(lu, enregistree, clause, definition, scenario);
  const saisi = avisDe(clause, definition, scenario);
  const lue = controle && controle.etat !== "non_evaluee" ? controle.etat : null;
  // Le sceau garde sa conclusion ; l'avis, lui, se relit dès que la clause ou la variante a changé.
  const perime = avisPerime(lue, remplacee || variante.changee);
  const conclu = perime ? null : lue;
  const courant = saisi && !saisi.aRevoir && !perime ? saisi.avis : null;
  const ancien = saisi && (saisi.aRevoir || perime) ? saisi.avis : null;
  const motif = controle?.etat === "non_evaluee" ? controle.motif : null;
  const signe = saisi && signatureDe(saisi.avis, lu);
  const editable = !lectureSeule && !perime && conclu !== "sans_objet" && (!conclu || reprise) && definition !== undefined;
  const rendre = (avis: AvisSaisi["avis"], motif: string) => {
    if (definition) changer({ ...ligne, clause: saisirAvis(clause, { scenario, definition, avis, motif }) });
  };
  const sansMotif = courant !== null && motifManquant(courant);

  return <li className="as-critere-large" data-studio-clause-variante={emplacement}>
    <b><span>{emplacement}. </span>{nom ? <span translate="no">{nom}</span> : <span>{MComparaison.variante.replace("{0}", emplacement)}</span>}</b>
    {conclu && <strong data-etat={conclu}>{conclu === "sans_objet" ? M.etatSansObjet : M.avisRendus[conclu === "satisfaite" ? "respectee" : "non_respectee"]}</strong>}
    {conclu === "sans_objet" && <p>{M.sansObjetClause}</p>}
    {conclu && conclu !== "sans_objet" && signe && <><Signature avis={signe} /><Cite texte={signe.motif} /></>}
    {ancien && <div className="as-clause-a-revoir">
      <p><strong>{M.avisARevoir}</strong></p>
      <p>{ancien.avis && M.avisRendus[ancien.avis]}</p>
      {signe && <Signature avis={signe} />}
      <Cite texte={ancien.motif} />
    </div>}
    {!conclu && !perime && !(ancien && motif === "avis_a_revoir") && (controle?.etat === "non_evaluee"
      ? <p>{controle.motif === "avis_absent" ? M.avisAttendu : <><b>{M.nonEvaluee}</b>. <span>{MComparaison.motifs[controle.motif]}</span></>}</p>
      : <p>{M.avisDemande}</p>)}
    {editable && <div className="as-critere-champs">
      <div>
        <label>{M.avis}
          <select value={courant?.avis ?? ""} onChange={e => rendre(e.target.value as AvisSaisi["avis"], courant?.motif ?? "")}>
            <option value="">{M.aExaminer}</option>
            <option value="respectee">{M.avisRendus.respectee}</option>
            <option value="non_respectee">{M.avisRendus.non_respectee}</option>
          </select>
        </label>
      </div>
      {courant && <div>
        <label>{M.motifAvis}
          <input type="text" value={courant.motif} maxLength={MOTIF_AVIS_MAX} translate="no"
            {...(sansMotif ? { "aria-invalid": true, "aria-describedby": id } : {})} onChange={e => rendre(courant.avis, e.target.value)} />
        </label>
        {sansMotif && <small className="as-critere-erreur" id={id}>{M.erreurs.motif}</small>}
      </div>}
    </div>}
    {!lectureSeule && conclu && conclu !== "sans_objet" && !reprise &&
      <button type="button" onClick={() => setReprise(true)}>{M.revoirAvis}</button>}
  </li>;
}

/**
 * Clause d'un règlement comme contrainte dure (STU-297). Fadi lit la clause et dira si elle touche la variante ; la personne
 * donne son avis et son motif. Rien n'est proposé, et un avis donné pour une autre version est montré à revoir.
 */
export function EditeurClause({ ligne, variantes, zoneEtude, couches, relireCouches, enregistree, lectureSeule, changer, nommer }: {
  ligne: LigneContrainte;
  variantes: readonly VarianteClause[];
  zoneEtude: ZoneEtude | null;
  couches: LectureCouchesDocumentaires;
  relireCouches: () => void;
  /** Contrainte de la révision lue, avant la saisie en cours. */
  enregistree: IntentionComparaison["contraintes"][number] | undefined;
  lectureSeule: boolean;
  changer: (ligne: LigneContrainte) => void;
  /** Nom de la clause lue, pour le titre de la section. */
  nommer: (nom: string | null) => void;
}) {
  const id = useId();
  const { lecture, attendue } = useClauses(zoneEtude, ligne);
  const { clause, definition } = ligne;
  const constats = lecture?.etat === "lue" ? lecture.valeur.constats.filter(({ empreinte }) => empreinte) : [];
  const constat = constats.find(({ code }) => code === clause?.code);
  const nom = constat ? nomDe(constat) : null;
  useEffect(() => nommer(nom), [nom]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!clause) return null;
  const erreurs = controlerContrainte(ligne);
  const { definition: _definition, ...sansDefinition } = ligne;
  const publiees = couches.etat === "prete" ? couches.couches : [];
  const couche = publiees.find(c => c.id === clause.couche);
  const remplacee = reglementRemplace(ligne, couches);
  const invalide = (champ: "couche" | "date" | "clause") =>
    erreurs[champ] ? { "aria-invalid": true, "aria-describedby": `${id}-${champ}` } : {};
  const erreur = (champ: "couche" | "date" | "clause") =>
    erreurs[champ] && <small className="as-critere-erreur" id={`${id}-${champ}`}>{M.erreurs[champ]}</small>;

  return <>
    <div>
      {couches.etat === "erreur" ? <p><span role="alert">{MESSAGES_CONTRAINTES.catalogueIndisponible}</span>{" "}
        <button type="button" onClick={relireCouches}>{MComparaison.sources.reessayer}</button></p>
        : couches.etat === "chargement" ? <p role="status">{MESSAGES_CONTRAINTES.chargementCatalogue}</p>
        : !publiees.length ? <p>{MESSAGES_CONTRAINTES.aucuneCouche}</p>
        : <label>{MESSAGES_CONTRAINTES.couche}
          <select value={couche?.id ?? ""} {...invalide("couche")} onChange={e => {
            const choisie = publiees.find(c => c.id === e.target.value);
            changer({ ...sansDefinition, clause: { ...clause, couche: choisie?.id ?? "", version: choisie?.version ?? "", code: "" } });
          }}>
            <option value="">{MESSAGES_CONTRAINTES.choisirCouche}</option>
            {publiees.map(c => <option key={c.id} value={c.id} translate="no">{c.titre}</option>)}
          </select>
        </label>}
      {erreur("couche")}
    </div>
    <div>
      <label>{MESSAGES_CONTRAINTES.dateExamen}
        <input type="date" value={clause.date} {...invalide("date")} onChange={e => changer({ ...ligne, clause: { ...clause, date: e.target.value } })} />
      </label>
      {erreur("date")}
    </div>
    {remplacee && <p className="as-critere-large" role="status">{M.versionRemplacee}</p>}
    {!zoneEtude ? <p className="as-critere-large">{MESSAGES_CONTRAINTES.aucuneZone}</p>
      : attendue && !lecture ? <p className="as-critere-large" role="status">{MESSAGES_CONTRAINTES.chargement}</p>
      : lecture?.etat === "refus" ? <p className="as-critere-large" role="alert">{lecture.motif}</p>
      : lecture?.etat === "lue" && <div className="as-critere-large">
        {constats.length === 0 ? <p>{M.aucuneClause}</p>
          : <label>{M.clause}
            <select value={constat?.code ?? ""} {...invalide("clause")} onChange={e => {
              const choisi = constats.find(({ code }) => code === e.target.value);
              const jugee = choisi && definitionDeClause(clause.couche, choisi);
              changer({ ...sansDefinition, ...(jugee ? { definition: jugee } : {}), clause: { ...clause, code: choisi?.code ?? "" } });
            }}>
              <option value="">{M.choisirClause}</option>
              {constats.map(c => <option key={c.code} value={c.code} translate="no">{nomDe(c)}</option>)}
            </select>
          </label>}
        {constats.length > 0 && erreur("clause")}
        {lecture.valeur.ecartes > 0 && <small>{MESSAGES_CONTRAINTES.ecartesCompte.replace("{0}", String(lecture.valeur.ecartes))}</small>}
      </div>}
    {constat && <DetailClause constat={constat} couche={couche} />}
    {(definition || clause.avis.length > 0) && (variantes.length === 0 ? <p className="as-critere-large">{M.variantesAbsentes}</p>
      : <ul className="as-critere-large as-clause-variantes">
        {variantes.map(variante => <VarianteDevantClause key={variante.scenario.id} ligne={ligne} variante={variante}
          enregistree={enregistree} remplacee={remplacee} lectureSeule={lectureSeule} changer={changer} />)}
      </ul>)}
    <p className="as-critere-large">{M.limiteClause}</p>
  </>;
}
