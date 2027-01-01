// Présenter › Vues (GDE-L12b, maquette v2 visée le 22.12.2026) : un diagramme GeoData publié de la zone retenue,
// choisi par l'auteur, rendu par l'entrée publique GeoData (D6) en lecture seule, en Plan 2D seulement.
// Les autres vues restent sans résultat. Aucun calcul n'est lancé ; la référence est gardée avec l'étude.
import { useEffect, useId, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { adresseDiagrammeGeoData, etatNavigationDiagramme, type ReferenceDiagrammeEtude } from "@parcours/domain-model";
import { ApercuDiagramme, type EtatApercuDiagramme, type MotifDiagrammeIndisponible } from "../../geodata/public/diagramme";
import { vues } from "./choix";
import {
  ecartDeZone, lireDiagrammesPublies, memeDiagramme, VUE_DIAGRAMME, type DiagrammePublie, type ListeDiagrammes, type ZoneRetenue } from "./diagramme-etude-client";
import { IconeRecit } from "./IconeRecit";
import { MESSAGES_PRESENTER as M, MESSAGES_VUES as V, MOTIFS_VUES_PROPRES } from "./messages";
import { MOTIFS_RECIT, remplir } from "./messages-recit";
import { adresseAnalyse } from "./navigation";
import { SectionPliee as SectionCarte } from "./SectionPliee";

export { VUE_DIAGRAMME };

export interface DiagrammeVues {
  zone: ZoneRetenue | null;
  choisi: ReferenceDiagrammeEtude | undefined;
  choisir(reference: ReferenceDiagrammeEtude | undefined): void;
}

/** Message d'un diagramme choisi et indisponible : rien du diagramme n'est affiché. */
export function motifVues(motif: MotifDiagrammeIndisponible): string {
  if (motif === "zone_divergente" || motif === "actualisation_requise") return MOTIFS_VUES_PROPRES.zone;
  if (motif === "indisponible") return MOTIFS_VUES_PROPRES.source;
  return MOTIFS_RECIT[motif];
}

/** Lit la liste des diagrammes publiés de la zone retenue, une fois par zone. */
function useDiagrammesPublies(zone: ZoneRetenue | null): ListeDiagrammes | null {
  const cle = zone ? zone.id + "@" + zone.revision : "";
  const [lu, recevoir] = useState<{ cle: string; liste: ListeDiagrammes }>();
  useEffect(() => {
    if (!zone) return;
    const controleur = new AbortController();
    void lireDiagrammesPublies(zone, controleur.signal).then(liste => {
      if (!controleur.signal.aborted) recevoir({ cle, liste });
    });
    return () => controleur.abort();
    // La clé couvre la zone : un nouvel objet de même contenu ne relance pas la lecture.
  }, [cle]);
  if (!zone) return null;
  return lu?.cle === cle ? lu.liste : { etat: "lecture" };
}

/** Section pliée par défaut, avec un résumé d'une ligne. */
export function SectionPliee({ titre, resume, children, attribut }: {
  titre: string; resume: string; children: ReactNode; attribut?: string;
}) {
  return <details className="as-presenter-pli" data-presenter-pli={attribut ?? ""}>
    <summary><strong>{titre}</strong><span>{resume}</span></summary>
    {children}
  </details>;
}

export function Preferences({ mode, vue }: { mode: string; vue: string }) {
  return <SectionPliee titre={M.preferences} resume={mode + " · " + vue} attribut="preferences">
    <dl className="as-presenter-preferences">
      <dt>{M.modeSouhaite}</dt><dd>{mode}</dd>
      <dt>{M.vueSouhaitee}</dt><dd>{vue}</dd>
    </dl>
  </SectionPliee>;
}

function Provenance({ reference, publieLe }: { reference: ReferenceDiagrammeEtude; publieLe: string | null }) {
  const resume = publieLe ? remplir(V.provenanceResume, reference.revision, publieLe) : remplir(V.provenanceRevision, reference.revision);
  return <SectionPliee titre={V.provenance} resume={resume} attribut="provenance">
    <dl className="as-presenter-preferences">
      <dt>{V.source}</dt><dd>{V.sourceValeur}</dd>
      <dt>{V.revision}</dt><dd>{remplir(V.revisionValeur, reference.revision, reference.zone.revision)}</dd>
      <dt>{V.empreinte}</dt><dd translate="no">{reference.empreinte.slice(0, 12)}</dd>
      {publieLe && <><dt>{V.publieLe}</dt><dd translate="no">{publieLe}</dd></>}
    </dl>
  </SectionPliee>;
}

function Diagramme({ reference, publieLe, surEtat }: {
  reference: ReferenceDiagrammeEtude; publieLe: string | null; surEtat(etat: EtatApercuDiagramme): void;
}) {
  const [etat, recevoir] = useState<EtatApercuDiagramme>({ etat: "lecture" });
  const signaler = (e: EtatApercuDiagramme) => { recevoir(e); surEtat(e); };
  return <>
    {etat.etat === "lecture" && <p role="status">{V.verification}</p>}
    {etat.etat === "indisponible" && <p className="as-presenter-avis" role="alert">
      <IconeRecit nom="alert-triangle" /> <strong>{V.diagrammeIndisponible}</strong><br />{motifVues(etat.motif)}
    </p>}
    <div className="as-presenter-diagramme" hidden={etat.etat !== "disponible"}>
      {/* Sans entrée (aucune couche, aucun repère, aucun relief), la légende n'est pas proposée. */}
      <ApercuDiagramme reference={reference} surEtat={signaler} legende={(contenu, entrees) => entrees > 0 &&
        <SectionPliee titre={V.legende} attribut="legende"
          resume={remplir(entrees > 1 ? V.entreesPlusieurs : V.entreesUne, entrees)}>{contenu}</SectionPliee>} />
    </div>
    {etat.etat === "disponible" && <>
      <Provenance reference={reference} publieLe={publieLe} />
      <p className="as-presenter-badges">
        <span><IconeRecit nom="lock" taille={14} /> {V.lectureSeule}</span>
        <span><IconeRecit nom="shield-check" taille={14} /> {V.verifie}</span>
      </p>
      <p className="as-presenter-note">{V.sansCalcul}</p>
    </>}
  </>;
}

const textePublicationsIllisibles = (n: number) => n > 1 ? remplir(V.publicationsIllisibles, n) : V.publicationIllisible;

/** Statut affiché sous « Plan 2D » dans la liste des vues. */
function statutPlan(liste: ListeDiagrammes | null, choisi: boolean, etat: EtatApercuDiagramme["etat"]): string {
  if (choisi) return etat === "indisponible" ? V.diagrammeIndisponible : V.diagrammePublie;
  if (liste?.etat === "prete" && liste.diagrammes.length) return V.choisirDiagramme;
  return M.aucunResultat;
}

export function VuesRepresentation({ mode, vue, diagramme }: { mode: string; vue: string; diagramme: DiagrammeVues }) {
  const { zone, choisi, choisir } = diagramme;
  const liste = useDiagrammesPublies(zone);
  const idListe = useId();
  // GDE-L12b-r2 : hors de sa zone (zone changée ou retirée dans Cadrer), le diagramme choisi n'est plus rendu ;
  // revenu dans sa zone, il est relu à neuf (la clé couvre la zone).
  const horsZone = choisi ? ecartDeZone(choisi, zone) : null;
  const cleRendu = choisi && !horsZone ? JSON.stringify([choisi, zone]) : "";
  const [etatRecu, recevoirEtat] = useState<{ cle: string; etat: EtatApercuDiagramme["etat"] }>();
  const etatChoisi: EtatApercuDiagramme["etat"] = horsZone ? "indisponible"
    : etatRecu?.cle === cleRendu ? etatRecu.etat : "lecture";
  const publies: DiagrammePublie[] = liste?.etat === "prete" ? liste.diagrammes : [];
  const courant = choisi && publies.find(d => memeDiagramme(d.reference, choisi));
  const proposable = !!choisi || publies.length > 0;
  const illisibles = liste?.etat === "prete" ? liste.illisibles : 0;

  function choisirIndice(valeur: string) {
    const lu = publies[Number(valeur)];
    if (lu) choisir(lu.reference);
  }

  return (
    <div className="as-presenter-grille">
      <ul className="as-presenter-carte as-presenter-options">
        {vues.map(valeur => valeur === VUE_DIAGRAMME && proposable
          ? <li key={valeur}>
            <button type="button" className="as-presenter-option-active" aria-pressed={!!choisi}
              onClick={() => document.getElementById(idListe)?.focus()}>
              <span>{valeur}</span>
              <small>{statutPlan(liste, !!choisi, etatChoisi)}</small>
            </button>
          </li>
          : <li key={valeur}>
            <button type="button" disabled>
              <span>{valeur}</span>
              <small>{M.aucunResultat}</small>
            </button>
          </li>)}
      </ul>
      <section className="as-presenter-carte" aria-label={M.representation} data-presenter-diagramme={choisi ? etatChoisi : "aucun"}>
        {/* Règle du 22.12.2026 : pliée par défaut ; le résumé dit le diagramme retenu ou ce qui manque ; une lecture
            impossible l'ouvre. */}
        <SectionCarte titre={M.representation} entier data-presenter-section="representation"
          ouvrirSi={!!horsZone || liste?.etat === "indisponible" || illisibles > 0}
          resume={choisi
            ? horsZone ? V.diagrammeIndisponible
              : courant ? <><span translate="no">{courant.nom}</span> · {remplir(V.optionRevision, courant.reference.revision)}</>
              : remplir(V.diagrammeRetenu, choisi.revision)
            : !zone ? V.zoneAucune
            : liste?.etat === "lecture" ? V.lectureListe
            : liste?.etat === "indisponible" ? V.listeIndisponible
            : illisibles > 0 && !proposable ? illisibles > 1 ? remplir(V.resumeIllisibles, illisibles) : V.resumeIllisible
            : liste?.etat === "prete" && !proposable ? V.aucunPublie : V.choisirDiagramme}>
        {!zone && !choisi && <div className="as-presenter-sans-resultat">
          <p>{V.zoneAucune}</p>
          <Link to={adresseAnalyse("cadrer")}>{V.allerCadrer}</Link>
        </div>}
        {zone && liste?.etat === "lecture" && !choisi && <p role="status">{V.lectureListe}</p>}
        {zone && liste?.etat === "indisponible" && <p className="as-presenter-avis" role="alert">
          <IconeRecit nom="alert-triangle" /> {V.listeIndisponible}
        </p>}
        {zone && illisibles > 0 && <p className="as-presenter-avis" role="alert">
          <IconeRecit nom="alert-triangle" /> {textePublicationsIllisibles(illisibles)}
        </p>}
        {zone && liste?.etat === "prete" && !proposable && <div className="as-presenter-sans-resultat">
          {illisibles > 0 ? <p>{V.verifierGeoData}</p> : <>
            <p>{V.aucunPublie}</p>
            <p>{V.creerPublier}</p>
          </>}
          <Link to="/geodata"><IconeRecit nom="external-link" /> {V.ouvrirGeoData}</Link>
        </div>}
        {liste?.etat === "prete" && liste.autresRevisions > 0 && !choisi && <p className="as-presenter-note">{V.autresRevisions}</p>}
        {proposable && <>
          <label className="as-presenter-choix" htmlFor={idListe}>{V.diagrammePublie}</label>
          <select id={idListe} value={courant ? String(publies.indexOf(courant)) : choisi ? "retenu" : ""}
            onChange={event => choisirIndice(event.target.value)}>
            {!choisi && <option value="" disabled>{V.choisirDiagramme}</option>}
            {choisi && !courant && <option value="retenu" disabled>{remplir(V.diagrammeRetenu, choisi.revision)}</option>}
            {publies.map((d, i) => <option key={d.reference.id + "@" + d.reference.revision} value={String(i)}>
              {d.nom + " · " + remplir(V.optionRevision, d.reference.revision)}
            </option>)}
          </select>
        </>}
        {choisi && <>
          {horsZone
            ? <p className="as-presenter-avis" role="alert">
              <IconeRecit nom="alert-triangle" /> <strong>{V.diagrammeIndisponible}</strong><br />{MOTIFS_VUES_PROPRES[horsZone]}
              {horsZone !== "zone" && <><br /><Link to={adresseAnalyse("cadrer")} data-presenter-cadrer="">{V.allerCadrer}</Link></>}
            </p>
            : <Diagramme key={cleRendu} reference={choisi} publieLe={courant?.publieLe ?? null}
              surEtat={e => recevoirEtat({ cle: cleRendu, etat: e.etat })} />}
          <div className="as-presenter-actions">
            {/* GDE-L12d : adresse directe du diagramme et de sa révision, retour à l'étude ; aucune position. */}
            <Link to={adresseDiagrammeGeoData(choisi, "etude")} state={etatNavigationDiagramme("etude")} className="as-presenter-action" data-presenter-geodata="">
              <IconeRecit nom="external-link" /> {V.ouvrirDansGeoData}</Link>
            <button type="button" onClick={() => choisir(undefined)}><IconeRecit nom="unlink" /> {V.retirer}</button>
          </div>
        </>}
        <Preferences mode={mode} vue={vue} />
        </SectionCarte>
      </section>
    </div>
  );
}
