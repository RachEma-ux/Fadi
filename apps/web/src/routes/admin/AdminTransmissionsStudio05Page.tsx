/**
 * Administration, transmissions Studio 05 (écran des routes d'ASP-L14c), sur le modèle des transmissions Studio 06.
 * L'administration de Fadi approuve, refuse ou retire la remise d'une publication d'analyse de site au Parcours. La
 * protection est au serveur (`requirePlatformRole("admin")`). Le rapport n'est montré que si le compte lit le projet ;
 * sinon la décision porte sur les références et les empreintes. Un refus ou un retrait demande un motif, que l'auteur lit
 * dans l'onglet Livrer. Les sections du détail sont pliées au départ, sauf la décision tant que la demande attend. Empreintes et
 * identifiants ne sont pas écrits : ils se copient. Au téléphone, une demande choisie remplace la liste.
 */
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Icon } from "../../components/Icon";
import { api, ApiError, apiRequest } from "../../lib/api";
import { LANGUE, NOMBRES } from "../../lib/i18n";
import { titreAffiche, type RapportLu } from "../../modules/studio/analyse-sites/livrer-client";
import { dateAffichee } from "../../modules/studio/etudes/economie/cadre-etude";
import { dateDuJour as dateDuJourLangue } from "../../modules/studio/etudes/economie/publication";
import { AdminNav } from "./AdminNav";
import { MfaRequired, MfaSessionRequired } from "./AdminUsersPage";
import { useRetourClavier } from "./retour-clavier";
import { blocageApprobation, corpsDecision, etatAffiche, lireDecision, lireDecisions, type DetailDecision, type EtatAffiche, type EtatDecision, type EtatProjet, type LigneDecision, type LimiteDemandee } from "./transmissions-studio05";
import "../../components/comptes/comptes.css";
import "./admin-transmissions-studio06.css";
import "./admin-transmissions-studio05.css";

const API = "/studio05/api/decisions";
type Filtre = EtatDecision | "toutes";

const M = {
  titre: "Transmissions Studio 05",
  mfa: "Réservé à l’administration de Fadi, session ouverte avec la double authentification.",
  filtre: "État",
  filtres: { "non-validee": "En attente", approuvee: "Approuvées", retiree: "Refusées ou retirées", toutes: "Toutes" } as Record<Filtre, string>,
  etats: { "non-validee": "En attente de décision", approuvee: "Approuvée", refusee: "Refusée", retiree: "Retirée", "refusee-ou-retiree": "Refusée ou retirée" } as Record<EtatAffiche, string>,
  colonnes: ["Demande", "Projet", "Étude", "Publication", "Révision", "Proposée le", "État"],
  aucune: "Aucune demande de transmission.",
  listeIndisponible: "Liste des demandes indisponible.",
  detailIndisponible: "Demande indisponible.",
  reessayer: "Réessayer",
  suite: "Afficher plus",
  suiteIndisponible: "La suite de la liste n’a pas pu être lue.",
  choisir: "Choisissez une demande pour l’examiner.",
  references: "Références transmises",
  projet: "Projet",
  projets: { supprime: "Projet supprimé", "nom-masque": "Nom non affiché : il porte une position", inconnu: "Nom non fourni" } as Record<Exclude<EtatProjet, "present">, string>,
  empreinte: "Empreinte de la publication",
  empreinteVerifiee: "Empreinte vérifiée",
  empreinteDifferente: "Empreinte différente ou publication illisible : cette demande ne peut pas être examinée.",
  empreinteConclusion: "Empreinte de la conclusion",
  source: "Source sans titre",
  copier: "Copier",
  copie: "Copié",
  copieRefusee: "Le navigateur refuse la copie.",
  retour: "Retour à la liste",
  relecture: "Relecture des références",
  relectures: {
    lisibles: "Les sources et les diagrammes cités se relisent.",
    source_reference_unavailable: "Une source n’est plus autorisée à la consultation ou à l’export.",
    recit_reference_unavailable: "Un diagramme GeoData cité par le récit ne se relit plus.",
    inconnu: "Non évalué",
  } as Record<DetailDecision["references"], string>,
  conclusion: "Conclusion transmise",
  sansConclusion: "Aucune conclusion transmise.",
  conclusionJointe: "Conclusion jointe",
  conclusionMasquee: "Texte réservé aux comptes qui lisent le projet.",
  rapport: "Rapport figé",
  rapportMasque: "Non lisible par ce compte",
  rapportMasqueAide: "Le rapport n’est montré qu’à un compte qui lit le projet. La décision porte sur les références et les empreintes.",
  rapportRetire: "Plus montré",
  rapportRetireAide: "Une référence citée ne se relit plus : le rapport n’est plus montré. La décision porte sur les références et les empreintes.",
  conclusionRetiree: "Le texte n’est plus montré : une référence citée ne se relit plus.",
  sansTitre: "Étude sans titre",
  sources: "Sources",
  recit: "Récit",
  limites: "Limites",
  conclusionAuteur: "Conclusion de l’auteur",
  rien: "Aucune.",
  decision: "Décision",
  decisionAPrendre: "À prendre",
  decisionRetrait: "Retrait possible",
  decisionFermee: "Fermée pour ce compte",
  info: "Une transmission approuvée paraît dans le Portfolio du projet. Elle peut ensuite être retirée.",
  motif: "Motif (obligatoire pour refuser ou retirer)",
  motifAide: "Motif communiqué au demandeur",
  motifManquant: "Écrivez le motif avant de refuser ou de retirer.",
  motifEnregistre: "Motif :",
  approuver: "Approuver",
  refuser: "Refuser",
  enregistree: "Décision enregistrée.",
  impossible: "Décision impossible.",
  refus: {
    source_reference_unavailable: "Une source du rapport n’est plus autorisée à la consultation ou à l’export : la transmission ne peut pas être approuvée.",
    recit_reference_unavailable: "Un diagramme GeoData cité par le récit ne se relit plus : la transmission ne peut pas être approuvée.",
    four_eyes: "Une transmission ne se tranche pas par la personne qui l’a proposée.",
    study_archived: "L’étude est archivée : la transmission ne peut pas être approuvée.",
    decision_transition: "Cette décision ne peut plus passer à cet état.",
    reason_required: "Écrivez le motif avant de refuser ou de retirer.",
    invalid_stored_publication: "La publication enregistrée est invalide.",
  } as Record<string, string>,
  introuvable: "Page introuvable : l’administration est réservée aux administrateurs de la plateforme, ou n’est pas activée sur ce serveur.",
};
/** Textes qui portent un numéro, une date ou un libellé ambigu : bilingues, hors traduction (comme Studio 06). */
const T = {
  fr: { demande: "Demande {0}", proposee: "Proposée le {0}", decidee: "Décidée le {0}", reference: "Étude {0}, publication {1}, révision {2}", retirer: "Retirer", nonAttestee: "Non attestée" },
  en: { demande: "Request {0}", proposee: "Proposed on {0}", decidee: "Decided on {0}", reference: "Study {0}, publication {1}, revision {2}", retirer: "Withdraw", nonAttestee: "Not attested" },
}[LANGUE];
// Une seule passe : une valeur contenant « {1} » ou « $& » reste telle quelle.
const gabarit = (motif: string, ...v: (string | number)[]) => motif.replace(/\{(\d+)\}/g, (m, i: string) => (v[Number(i)] === undefined ? m : String(v[Number(i)])));
const PASTILLE: Record<EtatDecision, string> = { "non-validee": "attente", approuvee: "approuvee", retiree: "retiree" };
const dateDuJour = (iso: string) => dateDuJourLangue(iso, LANGUE);

type Lecture<D> = { etat: "attente" } | { etat: "charge"; donnees: D } | { etat: "erreur"; code: string | null; statut: number | null };
const echec = (e: unknown): Lecture<never> => ({ etat: "erreur", code: e instanceof ApiError ? e.code ?? null : null, statut: e instanceof ApiError ? e.status : null });
const ILLISIBLE: Lecture<never> = { etat: "erreur", code: null, statut: null };

function Etiquette({ i }: { i: number }) {
  return <span className="admin-t06-etiquette" aria-hidden="true">{M.colonnes[i]}</span>;
}

function Pastille({ d }: { d: LigneDecision }) {
  return <span className="admin-t06-pastille" data-etat={PASTILLE[d.etat]}>{M.etats[etatAffiche(d)]}</span>;
}

function NomProjet({ d }: { d: LigneDecision }) {
  return d.projetNom !== null ? <span translate="no">{d.projetNom}</span> : <span>{M.projets[d.projetEtat === "present" ? "inconnu" : d.projetEtat]}</span>;
}

/** Empreinte ou identifiant : jamais écrit à l'écran, copié sur demande. `quoi` nomme la valeur pour un lecteur d'écran. */
function Copier({ valeur, quoi }: { valeur: string; quoi: string }) {
  const [etat, setEtat] = useState<"repos" | "copie" | "refusee">("repos");
  const id = useId();
  const copier = async () => {
    try { await navigator.clipboard.writeText(valeur); setEtat("copie"); } catch { setEtat("refusee"); }
  };
  return (
    <span className="admin-t05-copier">
      <span id={`${id}q`} className="sr-only">{quoi}</span>
      <button type="button" id={`${id}b`} className="button-secondary" aria-labelledby={`${id}b ${id}q`} onClick={() => void copier()} data-admin-t05-copier>{M.copier}</button>
      <small role="status">{etat === "copie" ? M.copie : etat === "refusee" ? M.copieRefusee : ""}</small>
    </span>
  );
}

/** Section pliée au départ, titre et résumé d'une ligne toujours visibles. `fixe` : toujours ouverte, sans pli (décision en attente). */
function Section({ nom, titre, resume, fixe = false, children }: { nom: string; titre: string; resume: ReactNode; fixe?: boolean; children: ReactNode }) {
  if (fixe) {
    return (
      <section className="admin-t05-section" data-admin-t05-section={nom} data-fixe>
        <div className="admin-t05-entete"><h3 className="admin-t05-titre">{titre}</h3><span className="admin-t05-resume">{resume}</span></div>
        <div className="admin-t05-corps">{children}</div>
      </section>
    );
  }
  return (
    <details className="admin-t05-section" data-admin-t05-section={nom}>
      <summary><Icon name="chevron-right" size={16} /><span className="admin-t05-titre">{titre}</span><span className="admin-t05-resume">{resume}</span></summary>
      <div className="admin-t05-corps">{children}</div>
    </details>
  );
}

function Rapport({ r }: { r: RapportLu }) {
  const contexte = [r.cadre.territoire, r.cadre.phase, r.cadre.scenario].filter(Boolean).join(" · ");
  return (
    <>
      {r.cadre.question && <p translate="no">{r.cadre.question}</p>}
      {contexte && <p translate="no">{contexte}</p>}
      <h3>{M.sources}</h3>
      {r.sources.length === 0 ? <p>{M.rien}</p> : <ul>{r.sources.map((s) => (
        <li key={s.id}>{s.titre ? <span translate="no">{s.titre}</span> : <span>{M.source}</span>}{" "}<Copier valeur={`${s.id} / ${s.empreinte}`} quoi={s.titre ?? M.source} /></li>
      ))}</ul>}
      <h3>{M.recit}</h3>
      {r.recit.length === 0 ? <p>{M.rien}</p> : <ol>{r.recit.map((c) => (
        <li key={c.id}>{c.titre ? <strong translate="no">{c.titre}</strong> : <strong>{titreAffiche(c)}</strong>}{c.legende && <><br /><span translate="no">{c.legende}</span></>}</li>
      ))}</ol>}
      <h3>{M.limites}</h3>
      {r.obligatoires.length + r.declarees.length === 0 ? <p>{M.rien}</p> : (
        <ul>
          {r.obligatoires.map((l) => <li key={l.code}>{l.texte}</li>)}
          {r.declarees.map((l, i) => <li key={`d${i}`} translate="no">{l}</li>)}
        </ul>
      )}
      <h3>{M.conclusionAuteur}</h3>
      {r.conclusion ? <p translate="no">{r.conclusion}</p> : <p>{M.rien}</p>}
    </>
  );
}

const ML = {
  titre: "Limite d’emprise au sol",
  aAttester: "À attester", attestee: "Attestée", limite: "Limite", document: "Document", reference: "Page ou article",
  date: "Date du document", ouvrir: "Ouvrir le document",
  identique: "Le document est celui de la publication.",
  approuver: "Approuver cette demande atteste aussi cette limite.",
  change: "Le document a changé depuis la publication : approuver n’attestera pas cette limite.",
  masquee: "Limite et document non lisibles par ce compte : approuver n’attestera pas cette limite, elle restera déclarée.",
  changeApres: "Le document a été remplacé ou retiré des sources du projet : l’attestation est tombée.",
  changeSans: "Le document a changé depuis la publication.",
  masqueeApres: "Limite et document non lisibles par ce compte.",
  nonRetenue: "Non retenue",
  remplacee: "La limite qui avait remplacé celle-ci ne tient plus : le projet n’en retient aucune.",
  reprendre: "Approuver de nouveau cette limite",
  reprise: "Limite approuvée de nouveau.",
};

/** La limite et son document se lisent dans la même demande ; sans eux, approuver ne l'atteste pas. */
function LimiteEmprise({ l, projet, attente, ferme, reprendre }: { l: LimiteDemandee; projet: string; attente: boolean; ferme: boolean; reprendre: () => void }) {
  const attestee = l.attestee && l.etat !== "document-change";
  const reprenable = l.etat === "document-present" && l.reprenable;
  const resume = reprenable ? ML.nonRetenue : attestee ? ML.attestee : attente && l.etat === "document-present" ? ML.aAttester : <span translate="no">{T.nonAttestee}</span>;
  return (
    <Section nom="limite" titre={ML.titre} fixe={attente || reprenable} resume={resume}>
      {l.etat === "masquee" ? <p className={attente ? "admin-t05-alerte" : undefined}>{attente ? ML.masquee : ML.masqueeApres}</p> : <>
        <dl className="admin-t06-definitions">
          <dt>{ML.limite}</dt><dd><strong>{`${new Intl.NumberFormat(NOMBRES).format(l.valeurM2)} m²`}</strong></dd>
          <dt>{ML.document}</dt><dd className="admin-t05-valeur"><span translate="no">{l.documentNom}</span>
            {l.fichier && <a className="button-secondary" href={api.stepFileUrl(projet, l.fichier.etape, l.fichier.id)} download={l.documentNom} data-admin-t05-document>
              <Icon name="file" size={18} />{ML.ouvrir}</a>}</dd>
          <dt>{ML.reference}</dt><dd translate="no">{l.reference}</dd>
          {l.dateDocument && <><dt>{ML.date}</dt><dd translate="no">{dateAffichee(l.dateDocument, LANGUE)}</dd></>}
        </dl>
        {l.etat === "document-change" ? <p className="admin-t05-alerte">{attente ? ML.change : l.attestee ? ML.changeApres : ML.changeSans}</p>
          : <p><span>{ML.identique}</span>{attente && <>{" "}<span>{ML.approuver}</span></>}</p>}
        {reprenable && <>
          <p className="admin-t05-alerte">{ML.remplacee}</p>
          <div className="admin-t06-actions"><button type="button" className="button-primary" disabled={ferme} onClick={reprendre} data-admin-t05-reprendre-limite>
            <Icon name="circle-check" size={18} />{ML.reprendre}</button></div>
        </>}
      </>}
    </Section>
  );
}

function Decision({ id, relire }: { id: string; relire: () => void }) {
  const [lecture, setLecture] = useState<Lecture<DetailDecision>>({ etat: "attente" });
  const [motif, setMotif] = useState("");
  const [motifManquant, setMotifManquant] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [avis, setAvis] = useState<{ ton: "info" | "erreur"; texte: string } | null>(null);
  const [generation, setGeneration] = useState(0);
  const champ = useRef<HTMLTextAreaElement>(null);
  const annonce = useRetourClavier(avis);

  // Une relecture garde le détail affiché : les sections ouvertes et le motif saisi restent en place.
  useEffect(() => {
    const c = new AbortController();
    void apiRequest<unknown>(`${API}/${encodeURIComponent(id)}`, { cache: "no-store", signal: c.signal })
      .then((v) => { const d = lireDecision(v); if (!c.signal.aborted) setLecture(d ? { etat: "charge", donnees: d } : ILLISIBLE); },
        (e) => { if (!c.signal.aborted) setLecture(echec(e)); });
    return () => c.abort();
  }, [id, generation]);

  const decider = async (etat: "approuvee" | "retiree") => {
    const corps = corpsDecision(etat, motif);
    setAvis(null);
    if (!corps) {
      setMotifManquant(true);
      champ.current?.focus();
      return;
    }
    setMotifManquant(false);
    await envoyer("", corps, M.enregistree);
  };
  const envoyer = async (suite: "" | "/limite", corps: object, reussite: string) => {
    setAvis(null);
    setOccupe(true);
    try {
      await apiRequest(`${API}/${encodeURIComponent(id)}${suite}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
      setAvis({ ton: "info", texte: reussite });
      setMotif("");
    } catch (e) {
      const code = e instanceof ApiError ? e.code ?? null : null;
      setAvis({ ton: "erreur", texte: (code !== null ? M.refus[code] : undefined) ?? M.impossible });
    } finally {
      setOccupe(false);
      // Le serveur fait foi : le détail et la liste sont relus après chaque geste, réussi ou non.
      setGeneration((g) => g + 1);
      relire();
    }
  };

  if (lecture.etat === "attente") return null;
  if (lecture.etat === "erreur") {
    return (
      <section className="panel admin-t06-detail">
        <p role="alert">{lecture.code === "invalid_stored_publication" ? M.empreinteDifferente : M.detailIndisponible}</p>
        <button type="button" className="button-secondary" onClick={() => setGeneration((g) => g + 1)}>{M.reessayer}</button>
      </section>
    );
  }
  const d = lecture.donnees;
  const ouverte = d.etat !== "retiree";
  const blocage = d.etat === "non-validee" ? blocageApprobation(d) : d.propre && ouverte ? "four_eyes" : null;
  const retire = d.references === "source_reference_unavailable" || d.references === "recit_reference_unavailable";
  const reference = gabarit(T.reference, d.etude, d.publication, d.revision);
  return (
    <section className="panel admin-t06-detail" aria-labelledby="admin-t05-detail" data-admin-t05-detail={d.id} data-etat={d.etat}>
      <h2 id="admin-t05-detail" translate="no">{gabarit(T.demande, d.id)}</h2>
      <p className="admin-t06-ligne"><Pastille d={d} /><small translate="no">{gabarit(T.proposee, dateDuJour(d.creeLe))}</small>
        {d.decideLe && <small translate="no">{gabarit(T.decidee, dateDuJour(d.decideLe))}</small>}</p>
      {d.motif && <p className="admin-t05-motif-lu"><span>{M.motifEnregistre}</span>{" "}<span translate="no">{d.motif}</span></p>}
      {blocage && <p role="alert" id="admin-t05-blocage" className="admin-t05-alerte" data-admin-t05-blocage={blocage}>{M.refus[blocage]}</p>}
      {avis && <p ref={annonce} tabIndex={-1} role={avis.ton === "erreur" ? "alert" : "status"} className={avis.ton === "erreur" ? "admin-t05-alerte" : undefined} data-admin-t05-avis>{avis.texte}</p>}

      <Section nom="references" titre={M.references} resume={<span translate="no">{reference}</span>}>
        <dl className="admin-t06-definitions">
          <dt>{M.projet}</dt><dd className="admin-t05-valeur"><NomProjet d={d} /><Copier valeur={d.projet} quoi={M.projet} /></dd>
          {/* Le serveur recalcule l'empreinte à chaque lecture et ne sert pas une publication qui en diffère. */}
          <dt>{M.empreinte}</dt><dd className="admin-t05-valeur"><span>{M.empreinteVerifiee}</span><Copier valeur={d.empreinte} quoi={M.empreinte} /></dd>
          <dt>{M.relecture}</dt><dd>{M.relectures[d.references]}</dd>
        </dl>
      </Section>
      {d.limite && <LimiteEmprise l={d.limite} projet={d.projet} attente={d.etat === "non-validee"}
        ferme={occupe || blocageApprobation(d) !== null} reprendre={() => void envoyer("/limite", {}, ML.reprise)} />}
      <Section nom="conclusion" titre={M.conclusion} resume={d.conclusions.length === 0 ? M.rien : M.conclusionJointe}>
        {d.conclusions.length === 0 ? <p>{M.sansConclusion}</p> : d.conclusions.map((c) => (
          <div key={c.id}>
            {c.texte !== null ? <p translate="no">{c.texte}</p> : <p>{retire ? M.conclusionRetiree : M.conclusionMasquee}</p>}
            {c.empreinte !== null && <p className="admin-t05-valeur"><span>{M.empreinteConclusion}</span><Copier valeur={c.empreinte} quoi={M.empreinteConclusion} /></p>}
          </div>
        ))}
      </Section>
      <Section nom="rapport" titre={M.rapport} resume={!d.rapport ? (retire ? M.rapportRetire : M.rapportMasque) : d.rapport.cadre.nom ? <span translate="no">{d.rapport.cadre.nom}</span> : M.sansTitre}>
        {d.rapport ? <Rapport r={d.rapport} /> : <p>{retire ? M.rapportRetireAide : M.rapportMasqueAide}</p>}
      </Section>
      {ouverte && (
        <Section nom="decision" titre={M.decision} fixe={d.etat === "non-validee"} resume={d.propre ? M.decisionFermee : d.etat === "approuvee" ? M.decisionRetrait : M.decisionAPrendre}>
          <p className="admin-t06-info"><Icon name="lock" size={18} /><span>{M.info}</span></p>
          <label className="admin-t06-motif">{M.motif}
            <textarea ref={champ} value={motif} maxLength={2000} placeholder={M.motifAide} disabled={occupe || d.propre}
              aria-invalid={motifManquant || undefined} aria-describedby={motifManquant ? "admin-t05-motif-manquant" : undefined}
              onChange={(e) => { setMotif(e.target.value); setMotifManquant(false); }} data-admin-t05-motif />
          </label>
          {motifManquant && <p role="alert" id="admin-t05-motif-manquant" className="admin-t05-alerte" data-admin-t05-motif-manquant>{M.motifManquant}</p>}
          <div className="admin-t06-actions">
            {d.etat === "non-validee" && (
              <button type="button" className="button-primary" disabled={occupe || blocage !== null}
                aria-describedby={blocage ? "admin-t05-blocage" : undefined} onClick={() => void decider("approuvee")} data-admin-t05-approuver>
                <Icon name="circle-check" size={18} />{M.approuver}
              </button>
            )}
            <button type="button" className="button-secondary" disabled={occupe || d.propre}
              aria-describedby={d.propre ? "admin-t05-blocage" : undefined} onClick={() => void decider("retiree")} data-admin-t05-retirer>
              <Icon name="circle-x" size={18} />{d.etat === "non-validee" ? M.refuser : <span translate="no">{T.retirer}</span>}
            </button>
          </div>
        </Section>
      )}
    </section>
  );
}

export function AdminTransmissionsStudio05Page() {
  const [filtre, setFiltre] = useState<Filtre>("non-validee");
  const [lecture, setLecture] = useState<Lecture<{ decisions: LigneDecision[]; suite: string | null }>>({ etat: "attente" });
  const [choisie, setChoisie] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);
  const [suite, setSuite] = useState<"repos" | "lecture" | "erreur">("repos");
  const page = useRef<AbortController | null>(null);
  const zone = useRef<HTMLDivElement>(null);
  const relire = useCallback(() => setGeneration((g) => g + 1), []);
  const chemin = useCallback((avant?: string) => {
    const q = new URLSearchParams();
    if (filtre !== "toutes") q.set("etat", filtre);
    if (avant) q.set("avant", avant);
    return q.size > 0 ? `${API}?${q}` : API;
  }, [filtre]);

  useEffect(() => {
    const c = new AbortController();
    page.current?.abort();
    page.current = c;
    setSuite("repos");
    void apiRequest<unknown>(chemin(), { cache: "no-store", signal: c.signal })
      .then((v) => { const l = lireDecisions(v); if (!c.signal.aborted) setLecture(l ? { etat: "charge", donnees: l } : ILLISIBLE); },
        (e) => { if (!c.signal.aborted) setLecture(echec(e)); });
    return () => page.current?.abort();
  }, [chemin, generation]);

  const lireSuite = async (avant: string) => {
    const c = page.current;
    if (!c || c.signal.aborted) return;
    setSuite("lecture");
    try {
      const l = lireDecisions(await apiRequest<unknown>(chemin(avant), { cache: "no-store", signal: c.signal }));
      if (c.signal.aborted) return;
      if (!l) { setSuite("erreur"); return; }
      setLecture((v) => v.etat === "charge" ? { etat: "charge", donnees: { decisions: [...v.donnees.decisions, ...l.decisions], suite: l.suite } } : v);
      setSuite("repos");
    } catch {
      if (!c.signal.aborted) setSuite("erreur");
    }
  };

  // Au téléphone la liste est masquée (feuille de style) : le geste mène en haut du détail, et le retour rend la ligne d'origine.
  const ouvrir = (id: string) => {
    setChoisie(id);
    requestAnimationFrame(() => {
      const retour = zone.current?.querySelector<HTMLElement>("[data-admin-t05-retour]");
      if (!retour || retour.offsetParent === null) return;
      retour.focus({ preventScroll: true });
      zone.current?.scrollIntoView({ block: "start" });
    });
  };
  const fermer = () => {
    const id = choisie;
    setChoisie(null);
    requestAnimationFrame(() => {
      const ligne = zone.current?.querySelector<HTMLElement>(`[data-admin-t05-ouvrir="${id}"]`);
      if (ligne) ligne.focus();
      else zone.current?.scrollIntoView({ block: "start" });
    });
  };

  if (lecture.etat === "erreur" && lecture.code === "mfa_required") return <MfaRequired />;
  if (lecture.etat === "erreur" && lecture.code === "mfa_session_required") return <MfaSessionRequired />;
  if (lecture.etat === "erreur" && lecture.statut === 404) return <main className="admin-page"><h1>Administration</h1><p role="alert">{M.introuvable}</p></main>;
  const lignes = lecture.etat === "charge" ? lecture.donnees.decisions : [];
  const avant = lecture.etat === "charge" ? lecture.donnees.suite : null;
  return (
    <main className="admin-page admin-t06 admin-t05" data-admin-transmissions-studio05>
      <h1>Administration</h1>
      <AdminNav />
      <p className="admin-t06-info"><Icon name="lock" size={18} /><span>{M.mfa}</span></p>
      <div className="admin-t06-filtres" role="group" aria-labelledby="admin-t05-filtre">
        <span id="admin-t05-filtre">{M.filtre}</span>
        <div>
          {(Object.keys(M.filtres) as Filtre[]).map((f) => (
            <button key={f} type="button" aria-pressed={filtre === f}
              onClick={() => { if (f === filtre) return; setLecture({ etat: "attente" }); setFiltre(f); setChoisie(null); }} data-admin-t05-filtre={f}>{M.filtres[f]}</button>
          ))}
        </div>
      </div>
      <div ref={zone} className="admin-t06-grille admin-t05-grille" data-detail={choisie ? "" : undefined}>
        <section className="panel admin-t05-liste" aria-label={M.titre}>
          {lecture.etat === "attente" ? null : lecture.etat === "erreur" ? (
            <><p role="alert">{M.listeIndisponible}</p><button type="button" className="button-secondary" onClick={relire}>{M.reessayer}</button></>
          ) : lignes.length === 0 ? <p>{M.aucune}</p> : (
            <table className="admin-t06-table">
              <thead><tr>{M.colonnes.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
              <tbody>
                {lignes.map((l) => (
                  <tr key={l.id} aria-current={choisie === l.id ? "true" : undefined} data-admin-t05-ligne={l.id}>
                    <td><Etiquette i={0} />
                      <button type="button" className="admin-t06-ouvrir" onClick={() => ouvrir(l.id)} data-admin-t05-ouvrir={l.id}>
                        <span translate="no">{gabarit(T.demande, l.id)}</span>
                      </button>
                    </td>
                    <td><Etiquette i={1} /><span className="admin-t05-projet"><NomProjet d={l} /></span></td>
                    <td><Etiquette i={2} /><span translate="no">{l.etude}</span></td>
                    <td><Etiquette i={3} /><span translate="no">{l.publication}</span></td>
                    <td><Etiquette i={4} /><span translate="no">{l.revision}</span></td>
                    <td><Etiquette i={5} /><span translate="no">{dateDuJour(l.creeLe)}</span></td>
                    <td><Etiquette i={6} /><Pastille d={l} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {avant && <button type="button" className="button-secondary admin-t05-suite" disabled={suite === "lecture"} onClick={() => void lireSuite(avant)} data-admin-t05-suite>{M.suite}</button>}
          {suite === "erreur" && <p role="alert">{M.suiteIndisponible}</p>}
        </section>
        {choisie ? (
          <div>
            <button type="button" className="button-secondary admin-t05-retour" onClick={fermer} data-admin-t05-retour><Icon name="arrow-right" size={18} />{M.retour}</button>
            <Decision key={choisie} id={choisie} relire={relire} />
          </div>
        )
          : lignes.length > 0 && <section className="panel admin-t06-detail"><p>{M.choisir}</p></section>}
      </div>
    </main>
  );
}
