/**
 * Administration — transmissions Studio 06 (L08c). L'administration de Fadi décide des propositions de transmission
 * d'une publication économique au Parcours (décision de Roch du 21.12.2026). La protection est au serveur
 * (`requirePlatformRole("admin")` : 404 hors administration, 403 sans double authentification prouvée par la session).
 * Le détail n'affiche que les références et les empreintes transmises, jamais un montant.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "../../components/Icon";
import { ApiError, apiRequest } from "../../lib/api";
import { LANGUE } from "../../lib/i18n";
import { dateDuJour as dateDuJourLangue } from "../../modules/studio/etudes/economie/publication";
import { AdminNav } from "./AdminNav";
import { MfaRequired, MfaSessionRequired } from "./AdminUsersPage";
import { useRetourClavier } from "./retour-clavier";
import { corpsDecision } from "./transmissions-studio05";
import "../../components/comptes/comptes.css";
import "./admin-transmissions-studio06.css";
import { API_DECISIONS_STUDIO06 as API, ajouterPage, cheminDecisions, lirePageDecisions } from "./transmissions-studio06-pages";

type Etat = "non-validee" | "approuvee" | "retiree";
type Filtre = Etat | "toutes";

const M = {
  titre: "Transmissions Studio 06",
  mfa: "Réservé à l’administration de Fadi, session ouverte avec la double authentification.",
  filtre: "État",
  filtres: { "non-validee": "En attente", approuvee: "Approuvées", retiree: "Retirées", toutes: "Toutes" } as Record<Filtre, string>,
  etats: { "non-validee": "En attente de décision", approuvee: "Approuvée", retiree: "Retirée" } as Record<Etat, string>,
  colonnes: ["Demande", "Projet", "Étude", "Publication", "Révision", "Proposée le", "État"],
  aucune: "Aucune demande de transmission.",
  listeIndisponible: "Liste des demandes indisponible.",
  choisir: "Choisissez une demande pour l’examiner.",
  references: "Références transmises",
  empreinte: "Empreinte de la publication",
  conclusion: "Conclusion transmise",
  sansConclusion: "Aucune conclusion transmise.",
  sourceIndisponible: "Une source du rapport n’est plus disponible ou n’autorise pas l’export : son contenu n’est plus servi.",
  info: "Approuver transmet au Parcours la référence et la conclusion, jamais un montant. Une décision approuvée peut ensuite être retirée.",
  motif: "Motif (obligatoire pour refuser ou retirer)",
  motifAide: "Motif communiqué au demandeur",
  motifManquant: "Écrivez le motif avant de refuser ou de retirer.",
  motifEnregistre: "Motif :",
  approuver: "Approuver",
  enregistree: "Décision enregistrée.",
  impossible: "Décision impossible.",
  // Revue B #881 : refus rendus dans la langue de l'interface (le message du serveur reste en français).
  refus: {
    source_reference_unavailable: "Une source du rapport n’est plus disponible ou n’autorise pas l’export : la transmission ne peut pas être approuvée.",
    four_eyes: "Une transmission ne se tranche pas par la personne qui l’a proposée.",
    study_archived: "L’étude est archivée : la transmission ne peut pas être approuvée.",
    decision_transition: "Cette décision ne peut plus passer à cet état.",
    reason_required: "Écrivez le motif avant de refuser ou de retirer.",
  } as Record<string, string>,
  plusAnciennes: "Afficher les demandes plus anciennes",
  chargementSuite: "Chargement des demandes plus anciennes",
  suiteIndisponible: "Suite de la liste indisponible.",
  introuvable: "Page introuvable : l’administration est réservée aux administrateurs de la plateforme, ou n’est pas activée sur ce serveur.",
};
/** Textes qui portent un numéro, une date ou un libellé ambigu : bilingues, hors traduction (comme Studio 06). */
const T = {
  fr: { demande: "Demande {0}", proposee: "Proposée le {0}", decidee: "Décidée le {0}", projet: "Projet {0}", reference: "Projet {0}, étude {1}, publication {2}, révision {3}", retirer: "Retirer",
    affichees: "{0} demandes affichées, les plus récentes d’abord.", toutesAffichees: "Toutes les demandes sont affichées ({0})." },
  en: { demande: "Request {0}", proposee: "Proposed on {0}", decidee: "Decided on {0}", projet: "Project {0}", reference: "Project {0}, study {1}, publication {2}, revision {3}", retirer: "Withdraw",
    affichees: "{0} requests shown, most recent first.", toutesAffichees: "All requests are shown ({0})." },
}[LANGUE];
// Une seule passe (revues B et D #881) : une valeur saisie contenant « {1} » ou « $& » reste telle quelle.
const gabarit = (motif: string, ...v: (string | number)[]) => motif.replace(/\{(\d+)\}/g, (m, i: string) => (v[Number(i)] === undefined ? m : String(v[Number(i)])));
const PASTILLE: Record<Etat, string> = { "non-validee": "attente", approuvee: "approuvee", retiree: "retiree" };

const dateDuJour = (iso: string) => dateDuJourLangue(iso, LANGUE);

interface Ligne { id: string; etat: Etat; projetCode: string | null; etude: string; publication: string; revision: number; creeLe: string }
interface RefK5 { projet: string; etude: string; variante: string; revision: string }
interface Detail {
  id: string; etat: Etat; projetCode: string | null; creeLe: string; decideLe: string | null; motif: string | null;
  etudes: { ref: RefK5; empreinte: string }[]; conclusions: { id: string; texte?: string; empreinte?: string }[];
  /** Revue D #881 : sources du rapport devenues indisponibles (contenu suspendu). */
  sourceIndisponible?: boolean;
}

type Lecture<T> = { etat: "attente" } | { etat: "charge"; donnees: T } | { etat: "erreur"; code: string | null; statut: number | null };
const echec = (e: unknown): Lecture<never> => ({ etat: "erreur", code: e instanceof ApiError ? e.code ?? null : null, statut: e instanceof ApiError ? e.status : null });

/** Intitulé de colonne répété dans la cellule, visible seulement quand la table est empilée (traduit comme le reste). */
function Etiquette({ i }: { i: number }) {
  return <span className="admin-t06-etiquette" aria-hidden="true">{M.colonnes[i]}</span>;
}

function Pastille({ etat }: { etat: Etat }) {
  return <span className="admin-t06-pastille" data-etat={PASTILLE[etat]}>{M.etats[etat]}</span>;
}

function Decision({ id, relire }: { id: string; relire: () => void }) {
  const [lecture, setLecture] = useState<Lecture<Detail>>({ etat: "attente" });
  const [motif, setMotif] = useState("");
  const [motifManquant, setMotifManquant] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [avis, setAvis] = useState<{ ton: "info" | "erreur"; texte: string } | null>(null);
  const [generation, setGeneration] = useState(0);
  const champ = useRef<HTMLTextAreaElement>(null);
  const annonce = useRetourClavier(avis);

  // Une relecture garde le détail affiché : l'avis et le focus restent en place.
  useEffect(() => {
    const c = new AbortController();
    void apiRequest<Detail>(`${API}/${encodeURIComponent(id)}`, { cache: "no-store", signal: c.signal })
      .then((d) => { if (!c.signal.aborted) setLecture({ etat: "charge", donnees: d }); }, (e) => { if (!c.signal.aborted) setLecture(echec(e)); });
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
    setOccupe(true);
    try {
      await apiRequest(`${API}/${encodeURIComponent(id)}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps),
      });
      setAvis({ ton: "info", texte: M.enregistree });
      setMotif("");
      setGeneration((g) => g + 1);
      relire();
    } catch (e) {
      const code = e instanceof ApiError ? e.code ?? null : null;
      setAvis({ ton: "erreur", texte: (code !== null ? M.refus[code] : undefined) ?? M.impossible });
      // Le détail est relu : un refus pour source indisponible désactive Approuver sans geste supplémentaire.
      setGeneration((g) => g + 1);
    } finally {
      setOccupe(false);
    }
  };

  if (lecture.etat === "attente") return null;
  if (lecture.etat === "erreur") return <section className="panel admin-t06-detail"><p role="alert">{M.impossible}</p></section>;
  const d = lecture.donnees;
  // Seconde lecture #881 : une source indisponible suspend la transmission, qui ne s'approuve plus (422 côté serveur).
  const suspendue = d.sourceIndisponible === true;
  return (
    <section className="panel admin-t06-detail" aria-labelledby="admin-t06-detail" data-admin-t06-detail={d.id} data-etat={d.etat}>
      <h2 id="admin-t06-detail" translate="no">{gabarit(T.demande, d.id)}</h2>
      <p className="admin-t06-ligne"><Pastille etat={d.etat} /><small translate="no">{gabarit(T.proposee, dateDuJour(d.creeLe))}</small>
        {d.decideLe && <small translate="no">{gabarit(T.decidee, dateDuJour(d.decideLe))}</small>}</p>
      {d.motif && <p><span>{M.motifEnregistre}</span>{" "}<span translate="no">{d.motif}</span></p>}
      {suspendue && <p role="alert" id="admin-t06-source-indisponible" data-admin-t06-source-indisponible>{M.sourceIndisponible}</p>}
      <dl className="admin-t06-definitions">
        <dt>{M.references}</dt>
        {d.etudes.map((e) => (
          <dd key={JSON.stringify(e.ref)} translate="no">{gabarit(T.reference, d.projetCode ?? e.ref.projet, e.ref.etude, e.ref.variante, e.ref.revision)}</dd>
        ))}
        <dt>{M.empreinte}</dt>
        {d.etudes.map((e) => <dd key={e.empreinte} className="admin-t06-empreinte" translate="no">{e.empreinte}</dd>)}
        <dt>{M.conclusion}</dt>
        {d.conclusions.length === 0 ? <dd>{M.sansConclusion}</dd> : d.conclusions.map((c) => (
          <dd key={c.id}>{c.texte !== undefined && <><span translate="no">{c.texte}</span><br /></>}<code className="admin-t06-empreinte" translate="no">{c.empreinte ?? c.id}</code></dd>
        ))}
      </dl>
      {d.etat !== "retiree" && (
        <>
          <p className="admin-t06-info"><Icon name="lock" size={18} /><span>{M.info}</span></p>
          <label className="admin-t06-motif">{M.motif}
            <textarea ref={champ} value={motif} maxLength={2000} placeholder={M.motifAide} disabled={occupe}
              aria-invalid={motifManquant || undefined} aria-describedby={motifManquant ? "admin-t06-motif-manquant" : undefined}
              onChange={(e) => { setMotif(e.target.value); setMotifManquant(false); }} data-admin-t06-motif />
          </label>
          {motifManquant && <p role="alert" id="admin-t06-motif-manquant" className="admin-t06-alerte" data-admin-t06-motif-manquant>{M.motifManquant}</p>}
          <div className="admin-t06-actions">
            {d.etat === "non-validee" && (
              <button type="button" className="button-primary" disabled={occupe || suspendue}
                aria-describedby={suspendue ? "admin-t06-source-indisponible" : undefined} onClick={() => void decider("approuvee")} data-admin-t06-approuver>
                <Icon name="circle-check" size={18} />{M.approuver}
              </button>
            )}
            <button type="button" className="button-secondary" disabled={occupe} onClick={() => void decider("retiree")} data-admin-t06-retirer>
              <Icon name="circle-x" size={18} /><span translate="no">{T.retirer}</span>
            </button>
          </div>
        </>
      )}
      {avis && <p ref={annonce} tabIndex={-1} role={avis.ton === "erreur" ? "alert" : "status"} data-admin-t06-avis>{avis.texte}</p>}
    </section>
  );
}

export function AdminTransmissionsStudio06Page() {
  const [filtre, setFiltre] = useState<Filtre>("non-validee");
  const [lecture, setLecture] = useState<Lecture<Ligne[]>>({ etat: "attente" });
  // Curseur de la page suivante (null : dernière page) et lecture de la suite en cours ou en échec.
  const [suite, setSuite] = useState<string | null>(null);
  const [suiteEtat, setSuiteEtat] = useState<"repos" | "chargement" | "erreur">("repos");
  const lectureSuite = useRef<AbortController | null>(null);
  const [choisie, setChoisie] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);
  const relire = useCallback(() => setGeneration((g) => g + 1), []);

  // Première page : à l'ouverture, à chaque changement de filtre et après une décision (la suite déjà lue est abandonnée).
  useEffect(() => {
    const c = new AbortController();
    // Le curseur de la liste précédente ne vaut plus : « plus anciennes » reste inactif jusqu'à la nouvelle première
    // page, qui remplace le curseur, sinon une suite demandée entre-temps mélangerait deux listes.
    lectureSuite.current?.abort();
    lectureSuite.current = null;
    setSuiteEtat("chargement");
    void apiRequest<unknown>(cheminDecisions(filtre, null), { cache: "no-store", signal: c.signal })
      .then((r) => {
        if (c.signal.aborted) return;
        const page = lirePageDecisions<Ligne>(r);
        setLecture({ etat: "charge", donnees: page.decisions });
        setSuite(page.suite);
        setSuiteEtat("repos");
      }, (e) => { if (!c.signal.aborted) { setLecture(echec(e)); setSuiteEtat("repos"); } });
    return () => c.abort();
  }, [filtre, generation]);
  useEffect(() => () => lectureSuite.current?.abort(), []);

  // Page suivante : ajoutée à la fin, la demande ouverte reste ouverte ; en échec, le bouton permet de réessayer.
  const plusAnciennes = () => {
    if (suite === null || lecture.etat !== "charge" || suiteEtat === "chargement") return;
    const c = new AbortController();
    lectureSuite.current = c;
    setSuiteEtat("chargement");
    void apiRequest<unknown>(cheminDecisions(filtre, suite), { cache: "no-store", signal: c.signal })
      .then((r) => {
        if (c.signal.aborted || lectureSuite.current !== c) return;
        const page = lirePageDecisions<Ligne>(r);
        setLecture((l) => (l.etat === "charge" ? { etat: "charge", donnees: ajouterPage(l.donnees, page.decisions) } : l));
        setSuite(page.suite);
        setSuiteEtat("repos");
      }, () => { if (!c.signal.aborted && lectureSuite.current === c) setSuiteEtat("erreur"); });
  };

  if (lecture.etat === "erreur" && lecture.code === "mfa_required") return <MfaRequired />;
  if (lecture.etat === "erreur" && lecture.code === "mfa_session_required") return <MfaSessionRequired />;
  if (lecture.etat === "erreur" && lecture.statut === 404) return <main className="admin-page"><h1>Administration</h1><p role="alert">{M.introuvable}</p></main>;
  return (
    <main className="admin-page admin-t06" data-admin-transmissions-studio06>
      <h1>Administration</h1>
      <AdminNav />
      <p className="admin-t06-info"><Icon name="lock" size={18} /><span>{M.mfa}</span></p>
      <div className="admin-t06-filtres" role="group" aria-labelledby="admin-t06-filtre">
        <span id="admin-t06-filtre">{M.filtre}</span>
        <div>
          {(Object.keys(M.filtres) as Filtre[]).map((f) => (
            <button key={f} type="button" aria-pressed={filtre === f} onClick={() => { setFiltre(f); setChoisie(null); }} data-admin-t06-filtre={f}>{M.filtres[f]}</button>
          ))}
        </div>
      </div>
      <div className="admin-t06-grille">
        <section className="panel" aria-label={M.titre}>
          {lecture.etat === "attente" ? null : lecture.etat === "erreur" ? <p role="alert">{M.listeIndisponible}</p>
            : lecture.donnees.length === 0 ? <p>{M.aucune}</p> : (
              <table className="admin-t06-table">
                <thead><tr>{M.colonnes.map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
                <tbody>
                  {lecture.donnees.map((l) => (
                    <tr key={l.id} aria-current={choisie === l.id ? "true" : undefined} data-admin-t06-ligne={l.id}>
                      <td><Etiquette i={0} />
                        <button type="button" className="admin-t06-ouvrir" onClick={() => setChoisie(l.id)} data-admin-t06-ouvrir={l.id}>
                          <span translate="no">{gabarit(T.demande, l.id)}</span>
                        </button>
                      </td>
                      <td><Etiquette i={1} /><span translate="no">{l.projetCode ?? ""}</span></td>
                      <td><Etiquette i={2} /><span translate="no">{l.etude}</span></td>
                      <td><Etiquette i={3} /><span translate="no">{l.publication}</span></td>
                      <td><Etiquette i={4} /><span translate="no">{l.revision}</span></td>
                      <td><Etiquette i={5} /><span translate="no">{dateDuJour(l.creeLe)}</span></td>
                      <td><Etiquette i={6} /><Pastille etat={l.etat} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          {lecture.etat === "charge" && lecture.donnees.length > 0 && (
            <div className="admin-t06-suite" data-admin-t06-suite={suite === null ? "fin" : "suite"}>
              <p translate="no">{gabarit(suite === null ? T.toutesAffichees : T.affichees, lecture.donnees.length)}</p>
              {suiteEtat === "erreur" && <p role="alert">{M.suiteIndisponible}</p>}
              {suite !== null && (
                <button type="button" className="admin-t06-ouvrir" disabled={suiteEtat === "chargement"} onClick={plusAnciennes} data-admin-t06-plus-anciennes>
                  <Icon name="history" size={18} />{suiteEtat === "chargement" ? M.chargementSuite : M.plusAnciennes}
                </button>
              )}
            </div>
          )}
        </section>
        {choisie ? <Decision key={choisie} id={choisie} relire={relire} />
          : lecture.etat === "charge" && lecture.donnees.length > 0 && <section className="panel admin-t06-detail"><p>{M.choisir}</p></section>}
      </div>
    </main>
  );
}
