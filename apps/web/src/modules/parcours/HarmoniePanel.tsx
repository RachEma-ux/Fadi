/**
 * Harmonie · ‹périmètre› · N choix retenus — le panneau d'une étape, tel
 * que `h7-app` le compose dans le prototype : données mobilisées et
 * intentions reçues, onglets Proposer / Comparer / Choix & transmission,
 * trois propositions A/B/C avec leurs arbitrages (retenir, adapter /
 * motiver, écarter avec motif, traduire au programme, dessiner, consigner
 * une vérification), « Actualiser les propositions », « Rapport de cette
 * étape », péremption (« Données pertinentes modifiées », « À réexaminer ·
 * choix conservé », « Source à réexaminer »), cadre de lecture. Les règles
 * s'exécutent côté serveur ; ses refus sont affichés tels quels sous la
 * proposition concernée.
 */
import { accord } from "@parcours/atelier-model";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api, type HarmonieDecisionInput, type HarmonieProposal, type ParcoursStep } from "../../lib/api";
import { SiteDataFold, SiteHero, type EnregistrerSite } from "./SiteHarmonie";
import { LOCALE, NOMBRES } from "../../lib/i18n";
import { ouNonEvalue } from "../../lib/non-evalue";
import { SectionPliable } from "../../components/SectionPliable";
import { AvisChamp, lienAvis } from "../../lib/avis-champ";
import { avisEcart, memeContenu, valeurAttendue } from "../../lib/saisie-gardee";
import { useSaisieGardee } from "../../lib/use-saisie-gardee";

/** « 1 proposition », « 3 propositions » : nombre et nom accordés (0 et 1 au singulier). */
const accorder = (n: number, un: string, plusieurs: string) => `${n.toLocaleString(NOMBRES)} ${n > 1 ? plusieurs : un}`;

/**
 * Pli du panneau : section pliable commune, sauf à l'étape 01 où le panneau vit dans la colonne de l'outil Parcelle
 * (document à part, styles du prototype) et garde ses plis d'origine.
 */
function Pli({ outil, nom, titre, resume, classe, children }: { outil: boolean; nom: string; titre: string; resume: string; classe: string; children: ReactNode }) {
  if (outil) return <details className={`h7-fold ${classe}`.trim()}><summary>{titre}</summary><div className="h7-fold-body">{children}</div></details>;
  return <SectionPliable nom={nom} titre={titre} resume={resume} sous classe={`h7-sous ${classe}`.trim()}><div className="h7-fold-body">{children}</div></SectionPliable>;
}

const fmt = (v: number) => v.toLocaleString(NOMBRES, { maximumFractionDigits: 2 });

/** `toast()` du prototype : un message d'état éphémère en bas de l'écran. */
export function HarmonieToast({ text, onDone }: { text: string | null; onDone: () => void }) {
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!text) return;
    const t = setTimeout(() => done.current(), 3600);
    return () => clearTimeout(t);
  }, [text]);
  if (!text) return null;
  return (
    <div className="h7-toast" role="status">
      {text}
    </div>
  );
}

export type HarmonieTab = "proposals" | "compare" | "transfer";

const pad2 = (n: number) => String(n).padStart(2, "0");

/** Envoie un arbitrage et rend l'étape enregistrée ; refusé : le refus est déjà dit (carte ou bandeau de conflit). */
type Arbitrer = (proposalId: string, input: HarmonieDecisionInput & { expectedVersion?: number }) => Promise<ParcoursStep>;
const LIBELLES_ARBITRAGE = { notes: "Adaptation proposée ou motif", owner: "Responsable", link: "Référence d’objet / fiche", proof: "Preuve / référence de revue" } as const;
type Arbitrage = Record<keyof typeof LIBELLES_ARBITRAGE, string>;
const arbitrageDe = ({ notes, owner, link, proof }: HarmonieProposal["decision"]): Arbitrage => ({ notes, owner, link, proof });

/** `why` réunit plusieurs phrases composées à part (profil, approche, contexte, relief) : une à une, chacune se traduit. */
function ProposalCard({
  projectId,
  q,
  stepNumber,
  onDecide,
  onView,
  pending,
  error,
}: {
  projectId: string;
  q: HarmonieProposal;
  stepNumber: number;
  onDecide: Arbitrer;
  /** Étape 01 : afficher le schéma de cette proposition (`view-site`). */
  onView: ((proposalId: string) => void) | null;
  pending: boolean;
  error: string | null;
}) {
  const { etat, controle } = useSaisieGardee(arbitrageDe(q.decision), { cle: `harmonie:${projectId}:${stepNumber}:${q.id}`, egal: memeContenu, champs: true });
  // Un arbitrage commencé avant de quitter l'écran se retrouve ouvert.
  const [open, setOpen] = useState(() => !controle.propre());
  const { notes, owner, link, proof } = etat.saisie;
  const taper = (champ: keyof Arbitrage, valeur: string) => controle.taper({ ...controle.etat().saisie, [champ]: valeur });
  const editorId = `editor-${q.id}`;
  // Arbitrage changé par quelqu'un d'autre pendant la saisie : dit sous sa case, jamais remplacé en silence.
  const autre = etat.autre?.valeur;
  const ecart = (k: keyof Arbitrage) => (autre && autre[k] !== etat.base[k] && autre[k] !== etat.saisie[k] ? avisEcart(LIBELLES_ARBITRAGE[k], autre[k], etat.saisie[k]) : null);
  const lien = (k: keyof Arbitrage) => lienAvis(`${editorId}-${k}`, ecart(k));
  const avis = (k: keyof Arbitrage) => <AvisChamp id={`${editorId}-${k}`} avis={ecart(k)} />;

  function submit(status: HarmonieDecisionInput["status"]) {
    // La version lue accompagne l'arbitrage : le serveur refuse d'écraser un arbitrage plus récent (409).
    const e = controle.etat();
    const envoyer = async () => {
      const recue = (await onDecide(q.id, { status, ...e.saisie, expectedVersion: q.decision.decisionVersion })).proposals.find((x) => x.id === q.id);
      return recue ? arbitrageDe(recue.decision) : e.saisie;
    };
    // Mêmes textes que le serveur : seul l'état de la proposition change, l'arbitrage part quand même.
    if (!e.echec && memeContenu(e.saisie, valeurAttendue(e))) envoyer().catch(() => undefined);
    else void controle.soumettre(e.saisie, envoyer, { file: true });
  }

  return (
    <article className={`h7-proposal${q.recommended ? " recommended" : ""}${q.retained ? " retained" : ""}${q.stale ? " stale" : ""}`} aria-labelledby={`${q.id}-title`} data-proposal={q.id}>
      <div className="h7-proposal-top">
        <span className="h7-kicker">{q.group === "local" ? `${q.ref.split("-LOCAL-")[0]} · LOCAL` : `${q.ref} · ${q.key}`}</span>
        <span className={`h7-chip${q.stale ? " warn" : q.retained ? " ok" : ""}${!q.stale && q.decision.status === "dismissed" ? " off" : ""}`}>
          {q.stale ? "À réexaminer · choix conservé" : q.stateLabel}
        </span>
      </div>
      <h3 id={`${q.id}-title`}>{q.title}</h3>
      {q.recommended && <p className="h7-reco">Proposition de départ privilégiée · à arbitrer</p>}
      {q.orphaned && <p className="h7-muted">Proposition absente des données courantes (modèle modifié) : le choix est conservé tel qu'il a été pris.</p>}
      <p className="h7-text">{q.text}</p>
      <dl>
        <dt>Pourquoi ici</dt>
        <dd>{q.why.split(/(?<=\.) /).map((phrase, i) => <span key={i}>{i > 0 ? " " : ""}{phrase}</span>)}</dd>
        <dt>Intérêt</dt>
        <dd>{q.benefit}</dd>
        <dt>Compromis</dt>
        <dd>{q.tradeoff}</dd>
        <dt>Conditions</dt>
        <dd>{q.conditions}</dd>
      </dl>
      <div className="h7-actions">
        <button type="button" className="button-primary" disabled={pending} onClick={() => submit("retained")}>
          {q.retained ? "Confirmer ce choix" : "Retenir"}
        </button>
        <button type="button" className="button-secondary" aria-expanded={open} aria-controls={editorId} onClick={() => setOpen((o) => !o)}>
          Adapter / motiver
        </button>
        {onView && (
          <button type="button" className="button-secondary" onClick={() => onView(q.id)}>
            Voir le schéma
          </button>
        )}
      </div>
      <details className="h7-editor" id={editorId} open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
        <summary>Arbitrage, responsable et preuve</summary>
        <form
          className="h7-form"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            submit("adapted");
          }}
        >
          <label className="wide">
            Adaptation proposée ou motif
            <textarea value={notes} maxLength={6000} rows={3} {...lien("notes")} onChange={(e) => taper("notes", e.target.value)} />
          </label>
          {avis("notes")}
          <label>
            Responsable
            <input value={owner} maxLength={250} {...lien("owner")} onChange={(e) => taper("owner", e.target.value)} />
          </label>
          {avis("owner")}
          <label>
            Référence d’objet / fiche
            <input value={link} maxLength={500} {...lien("link")} onChange={(e) => taper("link", e.target.value)} />
          </label>
          {avis("link")}
          <label className="wide">
            Preuve / référence de revue
            <textarea value={proof} maxLength={3000} rows={2} {...lien("proof")} onChange={(e) => taper("proof", e.target.value)} />
          </label>
          {avis("proof")}
          <div className="h7-actions">
            <button type="submit" className="button-primary" disabled={pending}>
              Retenir l’adaptation
            </button>
            <button type="button" className="button-secondary" disabled={pending} onClick={() => submit("dismissed")}>
              Écarter avec motif
            </button>
            {stepNumber >= 6 && (
              <button type="button" className="button-secondary" disabled={pending} onClick={() => submit("translated")}>
                Traduite au programme
              </button>
            )}
            {stepNumber >= 10 && (
              <button type="button" className="button-secondary" disabled={pending} onClick={() => submit("drawn")}>
                Dessinée — référence requise
              </button>
            )}
            <button type="button" className="button-secondary" disabled={pending} onClick={() => submit("verified")}>
              Consigner une vérification
            </button>
          </div>
          <p className="h7-muted">
            « Retenue », « traduite », « dessinée » et « vérifiée » ne sont pas équivalents. Une vérification est une déclaration accompagnée de preuve, pas une certification automatique.
          </p>
        </form>
      </details>
      {error && (
        <p className="h7-error" role="alert">
          {error}
        </p>
      )}
      {q.decision.history.length > 0 && (
        <small className="h7-muted">
          Version {q.decision.decisionVersion}
          {q.decision.updatedAt ? ` · ${new Date(q.decision.updatedAt).toLocaleString(LOCALE)}` : ""}
          {q.decision.owner ? <span translate="no"> · {q.decision.owner}</span> : null}
        </small>
      )}
      <small className="h7-muted h7-source">{q.source}</small>
    </article>
  );
}

/** `receivedHTML(id, p)` : les intentions reçues des étapes amont, « Source à réexaminer » quand l'origine est périmée, « Voir l’origine ». */
function ReceivedTable({ incoming, onGoto }: { incoming: ParcoursStep["incoming"]; onGoto: (stepNumber: number) => void }) {
  if (!incoming.length) {
    return <p className="h7-muted">Aucune intention amont retenue n’est encore transmise à cette étape. Les propositions restent possibles à partir de ses données disponibles.</p>;
  }
  return (
    <div className="h7-table-wrap">
      <table className="h7-table h7-received">
        <thead>
          <tr>
            <th>Origine</th>
            <th>Intention reçue</th>
            <th>État</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {incoming.map((q) => (
            <tr key={q.id}>
              <td>
                {q.originLabel}
                <br />
                <small>{q.ref}</small>
              </td>
              <td>{q.text}</td>
              <td>{q.originStale ? <span className="h7-chip warn">Source à réexaminer</span> : q.stateLabel}</td>
              <td>
                <button type="button" className="button-secondary" onClick={() => onGoto(q.origin)}>
                  Voir l’origine
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function HarmoniePanel({
  projectId,
  step,
  allSteps,
  onDecide,
  onGenerate,
  onGoto,
  pending,
  errors,
  onSaveSite = null,
  siteError = null,
  afterProposals = null,
  initialOpen = null,
  focus = null,
}: {
  projectId: string;
  step: ParcoursStep;
  allSteps: ParcoursStep[];
  onDecide: Arbitrer;
  /** « Actualiser les propositions » (`generate`). */
  onGenerate: () => void;
  /** « Voir l’origine » : ouvrir l'étape d'origine d'une intention reçue (`goto`). */
  onGoto: (stepNumber: number) => void;
  pending: boolean;
  /** Dernier refus du serveur par proposition (message en français). */
  errors: Record<string, string>;
  /** Étape 01 : enregistrement des données du site (`save-site`). */
  onSaveSite?: EnregistrerSite | null;
  siteError?: string | null;
  /** Étape 07 : le pli « Proposer un transfert surfacique à total constant » (`programmeTransferHTML`), sous les propositions. */
  afterProposals?: ReactNode;
  /** Panneau ouvert à l'arrivée (`H.open()` : liens « Ouvrir Harmony » des vues du programme). */
  initialOpen?: boolean | null;
  /** Demande d'ouverture sur un onglet (« Voir le choix Harmonie et sa transmission » du récit de l'exemple) : panneau ouvert, onglet choisi et amené à l'écran ; `nonce` distingue deux demandes identiques. */
  focus?: { tab: HarmonieTab; nonce: number } | null;
}) {
  const [tab, setTab] = useState<HarmonieTab>("proposals");
  // Étape 01 : panneau dans l'outil Parcelle, ouvert quand il reste à arbitrer (inchangé). Ailleurs : plié par défaut.
  const outil = step.number === 1;
  const [open, setOpen] = useState(initialOpen ?? (outil && step.retainedCount === 0 && step.proposals.length > 0));
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!focus) return;
    setOpen(true);
    setTab(focus.tab);
    // Après le rendu : l'onglet demandé reçoit le focus et vient au centre de l'écran (`transmission` de p118-resolved-app).
    const id = window.setTimeout(() => {
      const target = panelRef.current?.querySelector<HTMLButtonElement>(`.h7-tabs button[data-tab="${focus.tab}"]`);
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: "center", behavior: "smooth" });
    }, 50);
    return () => window.clearTimeout(id);
  }, [focus]);
  // Étape 01 : la proposition dont le schéma est affiché (`ui.siteProposal` du prototype).
  const [siteProposal, setSiteProposal] = useState<string | null>(null);
  const [siteFoldOpen, setSiteFoldOpen] = useState(false);
  if (step.proposals.length === 0) return null;
  const retained = step.proposals.filter((q) => q.retained);
  const partis = step.proposals.filter((q) => q.group === "parti");
  const locals = step.proposals.filter((q) => q.group === "local");
  const stepScope = (n: number) => {
    const d = allSteps.find((s) => s.number === n);
    return d?.scope ?? d?.title ?? `Étape ${n}`;
  };
  const site = step.number === 1 ? step.site : null;
  const activeSite = site ? (partis.find((q) => q.id === siteProposal) ?? partis.find((q) => q.retained) ?? partis[0] ?? null) : null;
  const recommendation = site?.recommendation ??
    step.recommendation ?? {
      key: "A",
      reason: "Parti de départ visant les intentions documentées et une intervention limitée ; à arbitrer avec les alternatives.",
    };
  function viewSite(id: string) {
    setSiteProposal(id);
    panelRef.current?.querySelector(".h7-site-hero")?.scrollIntoView({ behavior: "smooth" });
  }
  // Étape 20 : sans décision favorable à l'étape 19, les missions restent préparatoires.
  const decision19 = allSteps.find((s) => s.number === 19)?.content.fields["decision"];
  const missionsPreparatory = step.number === 20 && !["GO", "GO sous conditions"].includes(String(decision19 ?? ""));

  // Résumé plié : ce qui reste à faire, le nombre de propositions, la péremption et un refus du serveur, sans rien inventer.
  const refus = Object.values(errors).filter(Boolean);
  const resume = [
    refus.length > 0 && `Erreur · ${refus.length === 1 ? refus[0] : accorder(refus.length, "choix non enregistré", "choix non enregistrés")}`,
    step.retainedCount === 0 ? "À arbitrer" : accorder(step.retainedCount, "choix retenu", "choix retenus"),
    accorder(step.proposals.length, "proposition", "propositions"),
    step.stale && "À réexaminer",
  ].filter(Boolean).join(" · ");
  const contenu = (
      <div className="h7-content" ref={panelRef}>
        <header className="h7-head">
          <div>
            <span className="eyebrow">
              Harmonie · Étape {pad2(step.number)} · {step.scope}
            </span>
            <h2>Propositions pour cette étape</h2>
            {step.goal && <p className="h7-muted">{step.goal}</p>}
          </div>
          <div className="h7-actions">
            <button type="button" className="button-secondary" disabled={pending} onClick={onGenerate}>
              Actualiser les propositions
            </button>
            <a className="button-secondary h7-report" href={api.harmonieReportUrl(projectId, step.number)} download>
              Rapport de cette étape
            </a>
          </div>
        </header>
        {step.stale && (
          <div className="h7-callout warn h7-stale" role="status">
            <b>Données pertinentes modifiées.</b> Les choix sont conservés, mais doivent être réexaminés. Actualisez les propositions avant de les confirmer.
          </div>
        )}
        {missionsPreparatory && <div className="h7-callout warn">Les missions ci-dessous sont préparatoires. Aucune mission n’est engagée sans décision favorable.</div>}

        {site && onSaveSite ? (
          <SiteDataFold projectId={projectId} step={step} active={activeSite} onSave={onSaveSite} pending={pending} error={siteError} open={siteFoldOpen} onToggle={setSiteFoldOpen} />
        ) : (
          <Pli outil={outil} nom="harmonie-donnees" classe="" titre={outil ? `Données mobilisées et intentions reçues (${step.incoming.length})` : "Données mobilisées et intentions reçues"}
            resume={step.incoming.length === 0 ? "Aucune intention reçue" : accorder(step.incoming.length, "intention reçue", "intentions reçues")}>
              <p>
                <b>Objet :</b> {step.scope}. {step.inputs}
              </p>
              <p>
                <b>Type :</b> {step.profile.label}.
              </p>
              {step.programme && (
                <p>
                  Programme : {step.programme.spaceCount} fiches · {ouNonEvalue(step.programme.total, (v) => `${fmt(v)} m²`)} de cibles de travail, distincts de la géométrie.
                </p>
              )}
              {step.model && (
                <p>
                  Modèle courant : {step.model.floors.length} niveaux · {step.model.roomCount} zones · empreinte {step.model.nativeHash}.
                </p>
              )}
              <ReceivedTable incoming={step.incoming} onGoto={onGoto} />
              <p className="h7-muted">Les propositions utilisent seulement les données pertinentes à cette décision. Un changement de caméra ne modifie pas l’orientation du bâtiment.</p>
          </Pli>
        )}

        <nav className="h7-tabs" aria-label="Harmonie">
          {(
            [
              ["proposals", "Proposer"],
              ["compare", "Comparer"],
              ["transfer", "Choix & transmission"],
            ] as [HarmonieTab, string][]
          ).map(([key, label]) => (
            <button key={key} type="button" className={tab === key ? "sel" : ""} aria-pressed={tab === key} data-tab={key} onClick={() => setTab(key)}>
              {label}
            </button>
          ))}
        </nav>

        {tab === "proposals" && (
          <>
            {site && <SiteHero site={site} active={activeSite} />}
            <p className="h7-group">
              <b>{recommendation.key} · Proposition de départ</b> — {recommendation.reason}
            </p>
            <div className="h7-grid">
              {partis.map((q) => (
                <ProposalCard key={q.id} projectId={projectId} q={q} stepNumber={step.number} onDecide={onDecide} onView={site ? viewSite : null} pending={pending} error={errors[q.id] ?? null} />
              ))}
            </div>
            {locals.length > 0 && (
              <Pli outil={outil} nom="harmonie-locales" classe="h7-locals" titre={outil ? `${locals.length} propositions localisées sur les usages du modèle` : "Propositions localisées sur les usages du modèle"}
                resume={accorder(locals.length, "proposition", "propositions")}>
                <div className="h7-grid">
                  {locals.map((q) => (
                    <ProposalCard key={q.id} projectId={projectId} q={q} stepNumber={step.number} onDecide={onDecide} onView={null} pending={pending} error={errors[q.id] ?? null} />
                  ))}
                </div>
              </Pli>
            )}
            {afterProposals}
          </>
        )}

        {tab === "compare" && (
          <div className="h7-table-wrap">
            <table className="h7-table">
              <thead>
                <tr>
                  <th>Proposition</th>
                  <th>Intérêt</th>
                  <th>Compromis</th>
                  <th>Conditions</th>
                  <th>État</th>
                </tr>
              </thead>
              <tbody>
                {step.proposals.map((q) => (
                  <tr key={q.id}>
                    <td>
                      <b>{q.title}</b>
                      <br />
                      <small>{q.ref}</small>
                    </td>
                    <td>{q.benefit}</td>
                    <td>{q.tradeoff}</td>
                    <td>{q.conditions}</td>
                    <td>{q.stateLabel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "transfer" && (
          <div className="h7-transfer">
            <h3>Intentions reçues</h3>
            <ReceivedTable incoming={step.incoming} onGoto={onGoto} />
            <h3>Choix à transmettre</h3>
            {retained.length ? (
              <div className="h7-table-wrap">
                <table className="h7-table">
                  <thead>
                    <tr>
                      <th>Référence</th>
                      <th>Choix retenu</th>
                      <th>Destinations</th>
                      <th>État</th>
                    </tr>
                  </thead>
                  <tbody>
                    {retained.map((q) => (
                      <tr key={q.id}>
                        <td>{q.ref}</td>
                        <td>
                          <b>{q.title}</b>
                          <br />
                          {q.text}
                        </td>
                        <td>
                          {q.targets.length
                            ? q.targets.map((n) => (
                                <button key={n} type="button" className="h7-chip h7-goto" onClick={() => onGoto(n)}>
                                  {pad2(n)} · {stepScope(n)}
                                </button>
                              ))
                            : "Dossier de conception détaillée"}
                        </td>
                        <td>{q.stale ? "À réexaminer" : q.stateLabel}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p>Aucune proposition retenue à cette étape. Retenir ou adapter une proposition crée sa transmission.</p>
            )}
            <p className="h7-callout">La transmission ajoute une intention liée au dossier. Elle ne remplace pas vos textes manuels et ne dessine pas automatiquement un aménagement.</p>
          </div>
        )}

        <Pli outil={outil} nom="harmonie-cadre" classe="" titre="Cadre de lecture et éléments antérieurs conservés" resume={`Révision ${step.content.harmonie.revision}`}>
            {step.method && <p>{step.method}</p>}
            {step.deliverable && (
              <p>
                <b>Livrable :</b> {step.deliverable}
              </p>
            )}
            <p className="h7-muted">
              Les archives générales Harmony sont conservées dans le dossier, hors navigation. Les interprétations traditionnelles ne certifient ni sécurité, ni santé, ni prospérité.
            </p>
        </Pli>
        <footer className="h7-footer">
          Révision {step.content.harmonie.revision}
          {step.content.harmonie.generatedAt ? ` · ${new Date(step.content.harmonie.generatedAt).toLocaleString(LOCALE)}` : ""}
          {step.deliverable ? ` · ${step.deliverable}` : ""}
        </footer>
      </div>
  );
  if (outil) {
    return (
      <details className="h7-panel" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
        <summary>
          Harmonie · {step.scope ?? step.title} · {accord(step.retainedCount, "choix retenu", "choix retenus")}
          {step.stale ? " · à réexaminer" : ""}
        </summary>
        {contenu}
      </details>
    );
  }
  return (
    <SectionPliable nom="harmonie" classe="h7-panel est-pliable" titre={`Harmonie · ${step.scope ?? step.title}`} resume={resume}
      aRemplir={step.retainedCount === 0} alerte={refus.length > 0} ouverte={initialOpen ?? false} resultat={focus?.nonce}>
      {contenu}
    </SectionPliable>
  );
}
