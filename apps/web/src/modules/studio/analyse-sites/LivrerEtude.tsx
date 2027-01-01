/**
 * ASP-L14e (Studio 05) : onglet Livrer, d'après la maquette visée (21.12.2026).
 *
 * Projet (rattachement immuable), Publier (révision liée, conclusion et limites de l'auteur), Publications (voir,
 * imprimer, exporter en HTML une publication figée relue par le serveur) et Destinataires (proposition au Parcours ;
 * étude à consulter dans une Planche ou un dessin ; mesures envoyées à Studio 06 ; 04 : « Pas encore disponible »). Aucun raccourci clavier propre : boutons seuls, chacun
 * avec son icône. Les droits affichés sont ceux que le serveur renvoie ; le serveur les relit à chaque geste.
 */
import { Fragment, useCallback, useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ConfirmDialog } from "../../../components/comptes/ComptesUI";
import { FormeZoneEtude } from "../../../components/FormeZoneEtude";
import { Icon, type IconName } from "../../../components/Icon";
import { ApiError, apiRequest } from "../../../lib/api";
import {
  cartesRefusees, corpsPublication, dateForme, dateMesure, htmlPublication, limitesDesMesures, lireApercuPublication, lirePublication, lirePublications, lireRattachement, lireSuspension, lireTransmissions,
  mesureNonEvaluee, messageRefus, plusServie, projetAffiche, surfaceZoneEtude, projetsModifiables, remiseCourante, titreAffiche,
  type ApercuPublication, type CarteRefusee, type MesurePubliee, type ProjetModifiable, type ZoneEtudeLue, type PublicationListee, type PublicationLue, type Rattachement, type Suspension, type Transmission,
} from "./livrer-client";
import { translateNomSaisi } from "../../../lib/i18n/nom-saisi";
import { ReferencesTechniques } from "./ReferencesTechniques";
import { SectionPliee } from "./SectionPliee";
import { EnvoiStudio06 } from "./EnvoiStudio06";
import { RemisesConsultation } from "./RemisesConsultation";
import { lireEnvois, ouvrirEnvoi, resumeEnvoi, type EnvoisLus } from "./envoi-mesures";
import { MESSAGES_ENVOI, MESSAGES_LIVRER as M, MESSAGES_MESURES_PUBLIEES as P } from "./messages";
import { remplir } from "./messages-recit";
import { erreurProjet, limiteEnAttente, resumeLimites } from "./etats-sections";
import "./livrer-etude.css";

const API_ETUDES = "/studio05/api/studies";

interface Etat {
  rattachement: Rattachement;
  revisionCourante: number | null;
  publications: PublicationListee[];
  transmissions: Transmission[];
  /** Envois de la dernière publication vers Studio 06 ; `null` sans publication, ou si la réponse n'a pas pu être lue. */
  envois: EnvoisLus | null;
  /** Ce que la publication de la révision donnerait, lu avant l'envoi ; `null` si l'aperçu n'a pas pu être lu. */
  apercu: ApercuPublication | null;
  suspension: Suspension | null;
}

type Lecture = { etat: "chargement" | "erreur" } | ({ etat: "pret" } & Etat);
/** Projets modifiables : lus seulement sur le geste « Rattacher à un projet » (invariant « aucune requête de projet »). */
type ListeProjets = { etat: "repos" | "chargement" | "erreur" } | { etat: "pret"; liste: ProjetModifiable[] };

function Bouton({ icone, children, ...props }: { icone: IconName; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" {...props}><Icon name={icone} size={16} />{children}</button>;
}

const BADGES: Record<Transmission["etat"] | "aucune", { classe: string; texte: string }> = {
  aucune: { classe: "neutre", texte: M.nonProposee },
  "non-validee": { classe: "alerte", texte: M.proposee },
  approuvee: { classe: "ok", texte: M.approuvee },
  retiree: { classe: "refus", texte: M.retiree },
};

/** Résumé de la section Destinataires : l'état de la remise au Parcours, refus compris (règle du 22.12.2026). */
const RESUME_PARCOURS: Record<Transmission["etat"] | "aucune", string> = {
  aucune: M.resumeParcoursAucune,
  "non-validee": M.resumeParcoursProposee,
  approuvee: M.resumeParcoursApprouvee,
  retiree: M.resumeParcoursRetiree,
};

function telecharger(nom: string, contenu: string) {
  const url = URL.createObjectURL(new Blob([contenu], { type: "text/html;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function LivrerEtude({ etude, apercu }: { etude: { id: string; revision: number } | null; apercu: ReactNode }) {
  const [lecture, setLecture] = useState<Lecture>({ etat: "chargement" });
  const [generation, setGeneration] = useState(0);
  const [projetChoisi, setProjetChoisi] = useState("");
  const [confirme, setConfirme] = useState(false);
  const [projets, setProjets] = useState<ListeProjets>({ etat: "repos" });
  const lectureProjets = useRef<AbortController | null>(null);
  const [conclusion, setConclusion] = useState("");
  const [limites, setLimites] = useState<string[]>([]);
  const [limite, setLimite] = useState("");
  const [avecConclusion, setAvecConclusion] = useState(false);
  /** E90 : case décochée à chaque publication ; le choix vaut pour la révision où il est fait. */
  const [formePour, setFormePour] = useState<string | null>(null);
  const [retrait, setRetrait] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  /** Relecture après un geste : ce qui est affiché reste en place, les gestes attendent. */
  const [relit, setRelit] = useState(false);
  const attente = enCours || relit;
  const [statut, setStatut] = useState("");
  type Zone = "projet" | "publier" | "publications" | "destinataires";
  const [refus, setRefus] = useState<{ zone: Zone; code?: string; message: string; cartes: CarteRefusee[] } | null>(null);
  const [statutZone, setStatutZone] = useState<Zone>("publier");
  const [vue, setVue] = useState<PublicationLue | null>(null);
  const [impression, setImpression] = useState(false);
  const controleur = useRef<AbortController | null>(null);
  const demandeEnvoi = useRef<{ cle: string; requestId: string } | null>(null);
  const panneaux = useRef<HTMLDivElement>(null);
  const lue = useRef<string | null>(null);
  /** Dernier geste : l'élément d'où il est parti et son panneau, pour y rendre le focus. */
  const depart = useRef<{ element: Element | null; zone: Zone } | null>(null);
  const chemin = etude ? API_ETUDES + "/" + encodeURIComponent(etude.id) : null;
  const revisionEtude = etude?.revision ?? null;

  useEffect(() => {
    if (!chemin) return;
    const c = new AbortController();
    controleur.current = c;
    const cible = chemin + "/" + revisionEtude;
    if (lue.current !== cible) setLecture({ etat: "chargement" });
    void (async () => {
      try {
        const brut = await apiRequest<unknown>(chemin + "/rattachement", { cache: "no-store", signal: c.signal });
        const rattachement = lireRattachement(brut);
        if (!rattachement) throw new Error(M.erreurLecture);
        let publications: ReturnType<typeof lirePublications> = { revisionCourante: null, publications: [] };
        let transmissions: Transmission[] = [];
        let suspension: Suspension | null = null;
        let envois: EnvoisLus | null = null;
        if (rattachement.rattachee && rattachement.lecture) {
          publications = lirePublications(await apiRequest<unknown>(chemin + "/publications", { cache: "no-store", signal: c.signal }));
          const cible = publications.publications[0];
          if (cible) {
            const lues = await apiRequest<unknown>(
              chemin + "/publications/" + cible.id + "/transmissions", { cache: "no-store", signal: c.signal });
            transmissions = lireTransmissions(lues);
            suspension = lireSuspension(lues);
            // Une lecture manquée des envois se dit dans leur section ; le reste de l'onglet marche.
            envois = await apiRequest<unknown>(chemin + "/publications/" + cible.id + "/envois", { cache: "no-store", signal: c.signal }).then(lireEnvois, () => null);
          }
        }
        // Aperçu de la publication : un motif connu avant l'envoi. Sa lecture manquée n'empêche rien (le serveur
        // refuse de toute façon à l'envoi, avec le même motif).
        let apercu: ApercuPublication | null = null;
        if (revisionEtude !== null) {
          try {
            apercu = lireApercuPublication(await apiRequest<unknown>(chemin + "/apercu-publication/" + revisionEtude, { cache: "no-store", signal: c.signal }));
          } catch {
            apercu = null;
          }
        }
        if (!c.signal.aborted) {
          lue.current = cible;
          setLecture({ etat: "pret", rattachement, ...publications, transmissions, suspension, envois, apercu });
          setRelit(false);
        }
      } catch {
        if (!c.signal.aborted) {
          lue.current = null;
          setLecture({ etat: "erreur" });
          setRelit(false);
        }
      }
    })();
    return () => c.abort();
  }, [chemin, revisionEtude, generation]);

  // Autre étude : la liste des projets lue pour la précédente est abandonnée.
  useEffect(() => {
    setProjets({ etat: "repos" });
    setProjetChoisi("");
    setConfirme(false);
    return () => lectureProjets.current?.abort();
  }, [chemin]);

  // Geste « Rattacher à un projet » : seule lecture de /projects de l'onglet.
  const lireProjets = () => {
    lectureProjets.current?.abort();
    const c = new AbortController();
    lectureProjets.current = c;
    setProjets({ etat: "chargement" });
    apiRequest<unknown>("/projects", { cache: "no-store", signal: c.signal }).then(
      (v) => { if (!c.signal.aborted) setProjets({ etat: "pret", liste: projetsModifiables(v) }); },
      () => { if (!c.signal.aborted) setProjets({ etat: "erreur" }); },
    );
  };

  useEffect(() => {
    if (!impression) return;
    const fin = () => setImpression(false);
    window.addEventListener("afterprint", fin, { once: true });
    window.print();
    return () => window.removeEventListener("afterprint", fin);
  }, [impression]);

  const recharger = useCallback(() => {
    setRelit(true);
    setGeneration((g) => g + 1);
  }, []);

  // Un bouton désactivé ou retiré par le geste perd le focus : il revient au bouton, sinon à l'en-tête du panneau.
  useEffect(() => {
    if (attente || !depart.current) return;
    const { element, zone } = depart.current;
    depart.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    if (element instanceof HTMLButtonElement && element.isConnected && !element.disabled) element.focus();
    else panneaux.current?.querySelector<HTMLElement>(`[data-livrer-section="${zone}"] > :is(summary, h2)`)?.focus();
  }, [attente]);

  /**
   * L'aperçu ouvert est redemandé au serveur après un refus, d'où qu'il vienne, et après chaque relecture de l'onglet : s'il
   * n'est plus servi, il quitte l'écran. Une panne de réseau ou un serveur occupé ne retire rien.
   */
  const idVue = vue?.id ?? null;
  const relireVue = useCallback(async () => {
    if (!chemin || idVue === null) return;
    try {
      await apiRequest<unknown>(chemin + "/publications/" + idVue, { cache: "no-store" });
    } catch (e) {
      if (plusServie(e)) setVue((v) => (v?.id === idVue ? null : v));
    }
  }, [chemin, idVue]);
  const generationVue = useRef(generation);
  useEffect(() => {
    if (generationVue.current === generation) return;
    generationVue.current = generation;
    void relireVue();
  }, [generation, relireVue]);

  async function geste(zone: Zone, action: () => Promise<void>) {
    if (attente) return;
    depart.current = { element: document.activeElement, zone };
    setEnCours(true);
    setStatutZone(zone);
    setStatut("");
    setRefus(null);
    try {
      await action();
    } catch (e) {
      if (e instanceof ApiError) await relireVue();
      const code = e instanceof ApiError ? e.code : "";
      setRefus({ zone, code, message: messageRefus(code), cartes: e instanceof ApiError ? cartesRefusees(e.body) : [] });
    } finally {
      setEnCours(false);
    }
  }

  const lirePub = async (id: string) => {
    const lu = lirePublication(await apiRequest<unknown>(chemin + "/publications/" + id, { cache: "no-store" }));
    if (!lu) throw new Error(M.erreurLecture);
    return lu;
  };

  if (!etude || !chemin) {
    return <div className="as-livrer"><div className="as-livrer-panneaux"><p>{M.enregistrerDabord}</p></div><div>{apercu}</div></div>;
  }
  if (lecture.etat !== "pret") {
    return (
      <div className="as-livrer">
        <div className="as-livrer-panneaux">
          {lecture.etat === "chargement" ? <p role="status">{M.chargement}</p> : (
            <p role="alert">{M.erreurLecture} <Bouton icone="studio-redo" onClick={recharger}>{M.reessayer}</Bouton></p>
          )}
        </div>
        <div>{apercu}</div>
      </div>
    );
  }

  const { rattachement: r, publications, transmissions, suspension, envois, apercu: apercuPublication } = lecture;
  const revisionForme = etude.id + "/" + etude.revision;
  const contourPropose = apercuPublication?.publiable ? apercuPublication.forme : null;
  const montrerForme = contourPropose !== null && formePour === revisionForme;
  const retirerForme = (publication: string) => {
    setRetrait(null);
    void geste("publications", async () => {
      await apiRequest(chemin + "/publications/" + publication + "/forme", { method: "DELETE" });
      // La publication ouverte ne garde pas à l'écran une forme retirée.
      setVue((v) => (v?.id === publication ? { ...v, forme: null } : v));
      recharger();
    });
  };
  const motifPublication = apercuPublication && !apercuPublication.publiable ? messageRefus(apercuPublication.motif) : null;
  // Retour d'un geste, affiché dans le panneau où il a été fait.
  const retour = (zone: Zone) => (
    <>
      {statut && statutZone === zone && <p role="status">{statut}</p>}
      {refus?.zone === zone && (
        <div role="alert" className="as-refus">
          <p>{refus.message}</p>
          {refus.cartes.length > 0 && (
            <ul>{refus.cartes.map((c) => <li key={c.carte}>
              {c.phrase ? <>{c.couche && <><strong translate="no">{c.couche}</strong> · </>}<span>{c.phrase}</span></>
                : <>{M.carteRefusee} <code>{c.carte}</code> · <code>{c.motif}</code></>}
            </li>)}</ul>
          )}
        </div>
      )}
    </>
  );
  const cible = publications[0] ?? null;
  const remise = remiseCourante(transmissions);
  const projetAConfirmer = projets.etat === "pret" ? projets.liste.find((p) => p.id === projetChoisi) : undefined;
  const rattacher = () => {
    setConfirme(false);
    void geste("projet", async () => {
      await apiRequest(chemin + "/rattachement", { method: "PUT", body: JSON.stringify({ projectId: projetChoisi }) });
      recharger();
    });
  };
  const badge = BADGES[remise?.etat ?? "aucune"];
  // Seuls les envois sont relus : la section garde son ouverture et le focus reste où il est.
  const relireEnvois = async (publication: string) => {
    const lus = await apiRequest<unknown>(chemin + "/publications/" + publication + "/envois", { cache: "no-store" }).then(lireEnvois, () => null);
    void relireVue();
    setLecture((l) => (l.etat === "pret" && l.publications[0]?.id === publication ? { ...l, envois: lus } : l));
  };
  const envoyerMesures = (publication: string, etude06: string) => geste("destinataires", async () => {
    const cle = publication + "/" + etude06;
    // Même demande tant que l'envoi n'a pas abouti : un second essai rend le même reçu.
    if (demandeEnvoi.current?.cle !== cle) demandeEnvoi.current = { cle, requestId: crypto.randomUUID() };
    try {
      await apiRequest(chemin + "/publications/" + publication + "/envois", {
        method: "POST", body: JSON.stringify({ requestId: demandeEnvoi.current.requestId, etude: etude06 }),
      });
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) { demandeEnvoi.current = null; await relireEnvois(publication); }
      throw e;
    }
    demandeEnvoi.current = null;
    await relireEnvois(publication);
    setStatut(MESSAGES_ENVOI.envoyee);
  });
  const remiseVivante = remise !== null && remise.etat !== "retiree";
  const projetTexte = r.nomme ? projetAffiche(r.nomme) : r.projet ?? "";

  return (
    <div className="as-livrer">
      <div className="as-livrer-panneaux" ref={panneaux}>
        <SectionPliee niveau={2} data-livrer-section="projet" titre={<><Icon name="folder" size={18} />{M.projet}</>} entier
          ouvrirSi={erreurProjet(refus?.zone, projets.etat) !== null && (refus ?? true)} resume={erreurProjet(refus?.zone, projets.etat) ?? (!r.rattachee ? M.nonRattachee
            : r.lecture && projetTexte ? <><span>{M.rattachee}</span> · <span translate="no">{projetTexte}</span></>
            : <><span>{M.rattachee}</span> · <span>{M.projetMasque}</span></>)}>
          {r.rattachee ? (
            <>
              <p>
                <span className="as-badge ok">{M.rattachee}</span>{" "}
                {r.lecture ? <strong translate="no">{projetTexte}</strong> : <span>{M.projetMasque}</span>}
              </p>
              <p className="as-aide">
                {/* Un texte par droit : la phrase entière n'aurait pas de traduction. */}
                <span>{M.droits}</span> {[r.lecture && M.droitLecture, r.ecriture && M.droitEcriture, r.diffusion && M.droitDiffusion].filter(Boolean)
                  .map((droit, i) => <Fragment key={i}>{i > 0 && ", "}<span>{droit}</span></Fragment>)}
              </p>
              <p className="as-aide">{M.rattachementFige}</p>
            </>
          ) : (
            <>
              <p><span className="as-badge neutre">{M.nonRattachee}</span></p>
              {projets.etat !== "pret" ? (
                <>
                  <Bouton icone="folder" disabled={projets.etat === "chargement"} onClick={lireProjets} data-livrer-lire-projets="">
                    {projets.etat === "chargement" ? M.chargementProjets : M.rattacherProjet}
                  </Bouton>
                  {projets.etat === "erreur" && <p role="alert" className="as-refus">{M.erreurProjets}</p>}
                </>
              ) : projets.liste.length === 0 ? <p className="as-aide">{M.aucunProjet}</p> : (
                <>
                  <label>
                    {M.choisirProjet}
                    <select value={projetChoisi} onChange={(e) => setProjetChoisi(e.target.value)}>
                      <option value="" />
                      {projets.liste.map((p) => <option key={p.id} value={p.id} translate="no">{projetAffiche(p)}</option>)}
                    </select>
                  </label>
                  <Bouton icone="folder" disabled={!projetChoisi || attente} onClick={() => setConfirme(true)}>{M.rattacher}</Bouton>
                  <p className="as-aide">{M.rattachementFige}</p>
                  {confirme && projetAConfirmer && createPortal(
                    <ConfirmDialog title={M.confirmerRattachement} confirmLabel={M.rattacher} annulerDabord onClose={() => setConfirme(false)} onConfirm={rattacher}>
                      <p><strong translate="no">{projetAffiche(projetAConfirmer)}</strong></p>
                      <p>{M.rattachementDefinitif}</p>
                    </ConfirmDialog>, document.body)}
                </>
              )}
            </>
          )}
          {retour("projet")}
        </SectionPliee>

        <section className="as-panneau" aria-labelledby="as-livrer-publier" data-livrer-section="publier">
          <h2 id="as-livrer-publier" tabIndex={-1}><Icon name="upload" size={18} />{M.publierRevision} <span className="as-mono">{etude.revision}</span></h2>
          <p className="as-aide">{M.publicationFigeeAide}</p>
          {/* La conclusion est un texte saisi : seul résumé qui peut être coupé. */}
          <SectionPliee niveau={3} data-livrer-section="conclusion" titre={M.conclusion}
            ouvrirSi={refus?.code === "redaction" && refus}
            resume={conclusion.trim() ? <span translate="no">{conclusion.trim()}</span> : M.aucuneConclusion}>
            <label>
              {M.conclusionAuteur}
              <textarea rows={4} maxLength={2000} value={conclusion} onChange={(e) => setConclusion(e.target.value)} />
            </label>
          </SectionPliee>
          <SectionPliee niveau={3} data-livrer-section="limites" titre={M.limitesDossier} entier
            ouvrirSi={refus?.code === "redaction" && refus} resume={resumeLimites(limites.length, limite)}>
          <p className="as-aide">{M.limitesServeur}</p>
          {limites.length > 0 && (
            <ul className="as-limites">
              {limites.map((l, i) => (
                <li key={i}>
                  <span translate="no">{l}</span>
                  <Bouton icone="studio-delete" aria-label={M.retirer} title={M.retirer} onClick={() => setLimites(limites.filter((_, j) => j !== i))}>{""}</Bouton>
                </li>
              ))}
            </ul>
          )}
          <label>
            {M.ajouterLimite}
            <input value={limite} maxLength={2000} onChange={(e) => setLimite(e.target.value)} />
          </label>
          <Bouton icone="plus" disabled={!limite.trim() || limites.length >= 20} onClick={() => { setLimites([...limites, limite.trim()]); setLimite(""); }}>{M.ajouter}</Bouton>
          </SectionPliee>
          {apercuPublication?.publiable && apercuPublication.zoneEtude && (
            <>
              <p className="as-aide" data-livrer-zone-etude>
                <span>{M.apercuZoneEtude}</span> <NomEtSurface zone={apercuPublication.zoneEtude} />. <span>{montrerForme ? M.apercuZoneEtudeForme : M.apercuZoneEtudeLimite}</span>
              </p>
              <p className="as-aide" data-livrer-zone="">{M.zoneGardee}</p>
              {contourPropose && (
                <label className="as-case">
                  <input type="checkbox" checked={montrerForme} disabled={attente} onChange={(e) => setFormePour(e.target.checked ? revisionForme : null)} />
                  <strong>{M.montrerForme}</strong>
                </label>
              )}
              {montrerForme && (
                <div data-livrer-forme="">
                  <p className="as-aide">{M.formeApercu}</p>
                  <FormeZoneEtude contour={contourPropose} />
                  <p className="as-aide">{M.formeRetrait}</p>
                </div>
              )}
            </>
          )}
          <div className="as-livrer-actions">
            <Bouton icone="upload" className="as-primary" disabled={!r.rattachee || !r.ecriture || attente || motifPublication !== null || limiteEnAttente(limite)} onClick={() => void geste("publier", async () => {
              const corps = corpsPublication(etude.revision, conclusion, limites, crypto.randomUUID(), montrerForme);
              if (!corps) {
                setRefus({ zone: "publier", code: "redaction", message: M.refusRedaction, cartes: [] });
                return;
              }
              await apiRequest(chemin + "/publications", { method: "POST", body: JSON.stringify(corps) });
              setStatut(M.publie);
              setFormePour(null);
              recharger();
            })}>{M.publier}</Bouton>
          </div>
          {motifPublication && <p className="as-refus" role="status" data-livrer-motif-publication>{motifPublication}</p>}
          {limiteEnAttente(limite) && <p className="as-refus" role="status" data-livrer-motif-limite="">{M.motifLimiteNonAjoutee}</p>}
          {retour("publier")}
        </section>

        <SectionPliee niveau={2} data-livrer-section="publications" titre={<><Icon name="file" size={18} />{M.publications}</>} entier
          ouvrirSi={refus?.zone === "publications" && refus} resume={refus?.zone === "publications" ? M.resumeRefus
            : cible === null ? M.aucunePublication
            : remplir(M.publicationResume, String(cible.revision), lecture.revisionCourante === cible.revision ? M.aJour : M.posterieure)}>
          {publications.length === 0 ? <p className="as-aide">{M.aucunePublication}</p> : (
            <ul className="as-publications">
              {publications.map((p) => (
                <li key={p.id}>
                  <dl>
                    <dt>{M.revision}</dt><dd className="as-mono">{p.revision}</dd>
                    <dt>{M.publiee}</dt><dd>{new Date(p.publieLe).toLocaleString("fr-CH", { timeZone: "Europe/Zurich" })}</dd>
                    <dt>{M.etat}</dt>
                    <dd>{lecture.revisionCourante === p.revision
                      ? <span className="as-badge ok">{M.aJour}</span>
                      : <span className="as-badge alerte">{M.posterieure}</span>}</dd>
                  </dl>
                  {/* Règle du 22.12.2026 : l'empreinte, identifiant technique, se lit dans « Références techniques », entière. */}
                  <ReferencesTechniques titre={M.referencesTechniques} libelle={M.empreinte} data-livrer-publication-empreinte=""
                    lignes={[{ cle: p.id, texte: p.empreinte }]} />
                  {p.forme && <p className="as-aide" data-livrer-etat-forme={p.forme.etat}>
                    {p.forme.etat === "montree" ? M.formeMontree : remplir(M.formeRetiree, dateForme(p.forme.retireeLe))}
                  </p>}
                  <div className="as-livrer-actions">
                    <Bouton icone="review" disabled={attente} onClick={() => void geste("publications", async () => setVue(await lirePub(p.id)))}>{M.voir}</Bouton>
                    <Bouton icone="studio-print" disabled={attente || impression} onClick={() => void geste("publications", async () => {
                      setVue(await lirePub(p.id));
                      setImpression(true);
                    })}>{M.imprimer}</Bouton>
                    <Bouton icone="file" disabled={attente} onClick={() => void geste("publications", async () => {
                      const lu = await lirePub(p.id);
                      telecharger("studio-05-publication-" + p.id + ".html", htmlPublication(lu, projetTexte));
                    })}>{M.exporterHtml}</Bouton>
                    {p.forme?.etat === "montree" && <Bouton icone="studio-delete" disabled={attente} onClick={() => setRetrait(p.id)}>{M.retirerForme}</Bouton>}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="as-aide">{M.exportPasRemise}</p>
          {retrait !== null && createPortal(
            <ConfirmDialog title={M.confirmerRetraitForme} confirmLabel={M.retirerForme} annulerDabord onClose={() => setRetrait(null)} onConfirm={() => retirerForme(retrait)}>
              <p>{M.retraitFormeEffet}</p>
              <p>{M.retraitFormeDefinitif}</p>
            </ConfirmDialog>, document.body)}
          {retour("publications")}
        </SectionPliee>

        <SectionPliee niveau={2} data-livrer-section="destinataires" titre={<><Icon name="arrow-right" size={18} />{M.destinataires}</>} entier
          ouvrirSi={refus?.zone === "destinataires" ? refus : remise?.etat === "retiree" || ouvrirEnvoi(envois)}
          resume={refus?.zone === "destinataires" ? M.resumeRefus : <>
            <span>{RESUME_PARCOURS[remise?.etat ?? "aucune"]}</span>{cible && <>. <span>{resumeEnvoi(envois, cible.revision)}</span></>}.
          </>}>
          <div className="as-destinataire">
            <p><strong>{M.parcours}</strong> <span className={"as-badge " + badge.classe}>{badge.texte}</span></p>
            {!cible ? <p className="as-aide">{M.choisirPublication}</p> : (
              <>
                <label className="as-case">
                  <input type="checkbox" checked={avecConclusion} disabled={!r.diffusion || remiseVivante || attente}
                    onChange={(e) => setAvecConclusion(e.target.checked)} />
                  {M.joindreConclusion}
                </label>
                <Bouton icone="arrow-right" className="as-primary" disabled={!r.diffusion || remiseVivante || attente} onClick={() => void geste("destinataires", async () => {
                  await apiRequest(chemin + "/publications/" + cible.id + "/transmissions", {
                    method: "POST", body: JSON.stringify({ requestId: crypto.randomUUID(), conclusion: avecConclusion }),
                  });
                  recharger();
                })}>{M.proposer}</Bouton>
              </>
            )}
            <p className="as-aide">{M.aideRemise}</p>
            {remise && remise.etat !== "non-validee" && (
              <p className={"as-recu" + (remise.etat === "retiree" ? " refus" : "")} role="status">
                {M.decision} <span className="as-mono">{remise.decision}</span>
                {remise.decideLe && <> · {new Date(remise.decideLe).toLocaleString("fr-CH", { timeZone: "Europe/Zurich" })}</>}.{" "}
                {remise.etat === "retiree" ? M.remiseRetiree : suspension === null && M.remiseApprouvee}
                {remise.motif && <> {M.motif} : <span translate="no">{remise.motif}</span></>}
              </p>
            )}
            {remiseVivante && suspension && (
              <p className="as-recu refus" role="status" data-remise-suspendue>
                {suspension === "source_reference_unavailable" ? M.suspendueSource : M.suspendueRecit}
              </p>
            )}
          </div>
          {cible && r.projet && <RemisesConsultation etude={chemin} publication={cible} projet={r.projet} refusee={relireVue} />}
          <div className="as-destinataire">
            <p><strong>{M.studio04}</strong> <span className="as-badge neutre">{M.pasEncoreDisponible}</span></p>
            <p className="as-aide">{M.studio04Motif}</p>
          </div>
          {cible && <EnvoiStudio06 envois={envois} revision={cible.revision} enCours={attente}
            envoyer={(id) => void envoyerMesures(cible.id, id)} recharger={() => void relireEnvois(cible.id)} />}
          {retour("destinataires")}
        </SectionPliee>

      </div>

      <div className="as-livrer-apercu">
        {vue ? (
          <>
            <Bouton icone="studio-cancel" onClick={() => setVue(null)}>{M.fermer}</Bouton>
            <article className="as-paper" data-impression-revision={impression ? "" : undefined}>
              <small>STUDIO 05 · {M.publicationFigee} {vue.rapport.etudeRevision}, {M.figee}</small>
              <h2>{vue.rapport.cadre.nom ? <span translate="no">{vue.rapport.cadre.nom}</span> : M.sansTitre}</h2>
              <p translate="no">{vue.rapport.cadre.question}</p>
              <p translate="no">{[vue.rapport.cadre.territoire, vue.rapport.cadre.phase, vue.rapport.cadre.scenario].filter(Boolean).join(" · ")}</p>
              {vue.rapport.zoneEtude && <p data-livrer-vue-zone-etude><span>{M.zoneEtudeLibelle}</span> <NomEtSurface zone={vue.rapport.zoneEtude} /></p>}
              {vue.rapport.zoneEtude && vue.forme && <FormeZoneEtude contour={vue.forme} />}
              <h3>{M.sources}</h3>
              {vue.rapport.sources.length === 0 ? <p>{M.aucuneSourceRetenue}</p> : <ul>{vue.rapport.sources.map((s) => (
                <li key={s.id}>{s.titre ? <span translate="no">{s.titre}</span> : <span>{M.sourceSansTitre}</span>}</li>
              ))}</ul>}
              {/* Visa du 22.12.2026 : identifiant et empreinte entière de chaque source citée, dans une section pliée. */}
              <ReferencesTechniques titre={M.referencesTechniques} libelle={M.referencesSources} data-livrer-references-sources="" impression={impression}
                lignes={vue.rapport.sources.map((s) => ({ cle: s.id, texte: `${s.id} / ${s.empreinte}` }))} />
              <h3>{M.recit}</h3>
              {vue.rapport.recit.length === 0 ? <p>{M.aucun}</p> : (
                <ol>{vue.rapport.recit.map((c) => <li key={c.id}>
                  <strong>{c.titre ? <span translate="no">{c.titre}</span> : <span data-livrer-titre-defaut="">{titreAffiche(c)}</span>}</strong>
                  {c.legende && <> · <span translate="no">{c.legende}</span></>}
                  {c.genre === "resultat" && <Mesure mesure={vue.rapport.mesures.find((m) => m.carte === c.id)} />}
                </li>)}</ol>
              )}
              <h3>{M.limites}</h3>
              <ul>
                {vue.rapport.obligatoires.map((l) => <li key={l.code}>{l.texte}</li>)}
                {limitesDesMesures(vue.rapport).map((l) => <li key={"m" + l}>{l}</li>)}
                {vue.rapport.declarees.map((l, i) => <li key={"d" + i} translate="no">{l}</li>)}
              </ul>
              {vue.rapport.obligatoires.length + limitesDesMesures(vue.rapport).length + vue.rapport.declarees.length === 0 && <p>{M.aucune}</p>}
              <ReferencesTechniques titre={P.referencesTechniques} libelle={P.references} data-livrer-references-mesures="" impression={impression}
                lignes={vue.rapport.mesures.flatMap((m) => m.references.map((texte, i) => ({ cle: m.carte + i, texte })))} />
              <h3>{M.conclusion}</h3>
              {vue.rapport.conclusion ? <p translate="no">{vue.rapport.conclusion}</p> : <p>{M.aucune}</p>}
              <h3>{M.statuts}</h3>
              <p>{M.statutsTexte}</p>
            </article>
          </>
        ) : apercu}
      </div>
    </div>
  );
}

/** Mesure figée d'une carte « résultat » : valeurs et unités, méthode, date ; ou « Non évalué : motif » (ASP-L16-7). */
function Mesure({ mesure }: { mesure: MesurePubliee | undefined }) {
  const absente = mesureNonEvaluee(mesure);
  return (
    <dl className="as-mesure-publiee" data-livrer-mesure="">
      {absente !== null ? <><dt>{P.valeur}</dt><dd>{absente}</dd></>
        : mesure!.valeurs!.map((v) => <Fragment key={v.libelle}><dt>{v.libelle}</dt><dd>{v.texte}</dd></Fragment>)}
      {mesure && <><dt>{P.perimetre}</dt><dd>{P.zoneEtude}</dd>
        <dt>{P.periode}</dt><dd>{mesure.periode === null ? P.periodeNonEvaluee : <span translate="no">{mesure.periode}</span>}</dd>
        <dt>{P.methode}</dt><dd>{mesure.methode}</dd><dt>{P.date}</dt><dd>{dateMesure(mesure.mesureLe)}</dd></>}
    </dl>
  );
}

/** Zone d'étude à l'écran : nom saisi jamais traduit, surface écrite à la française. */
function NomEtSurface({ zone }: { zone: ZoneEtudeLue }) {
  return <><span translate={translateNomSaisi(zone.nom)}>{zone.nom}</span>, <span>{surfaceZoneEtude(zone)}</span></>;
}
