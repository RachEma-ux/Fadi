import { SectionAssistantIntegre } from "./assistant-integre";
/**
 * Boîte « Agents » de la Planche (famille F23, lot 1 ; maquettes `analyses/familles/F23-IA/maquettes/f23-lot-1a` à
 * `1f`, points 44 et 47 accordés par le maître d'ouvrage le 29.11.2026) et son bouton du coin bas droit de la vue.
 *
 * L'agent est l'assistant de la personne (Claude sur son ordinateur, par exemple), branché par un jeton qu'elle crée
 * ici : mot de passe redemandé, portée (cette Planche ou toutes ses Planches), validité 1 à 90 jours (30 par défaut) ;
 * le jeton n'est montré qu'une fois, puis révocable. L'adresse du serveur et le relais local se copient ici ; le journal
 * montre ce que l'agent a lu. Rien n'est écrit dans la Planche par l'agent.
 */
import { PanneauPropositionsAgents,type PropsPropositionsAgents } from "./panneau-propositions-agents";
import { CatalogueAgents } from "./catalogue-agents";
import { SectionPliable } from "./section-pliable";
import { afficherRaccourci } from "./outils-planche";
import { useCallback, useEffect, useState } from "react";
import { JOURS_JETON_AGENT, MAX_NOM_JETON_AGENT, type Pictogramme as PictogrammeRegistre } from "@parcours/sandbox-planche-model";
import { t, type CleMessage } from "../messages";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { adresseServeurAgents, apiAgentsPlanche, commandeRelaisLocal, RefusAgents, type DemandeVueAgent, type ReponseVueAgent, type EvenementAgentLu, type JetonAgentCree, type JetonAgentLu } from "./agents-client";

const deux = (n: number) => String(n).padStart(2, "0");
/** « 15.12.2026 » */
export const dateAgent = (iso: string): string => {
  const d = new Date(iso);
  return `${deux(d.getDate())}.${deux(d.getMonth() + 1)}.${d.getFullYear()}`;
};
/** « 18 h 52 » */
export const heureAgent = (iso: string): string => {
  const d = new Date(iso);
  return t("planche.agents.heure", { h: String(d.getHours()), m: deux(d.getMinutes()) });
};
const memeJour = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
/** « aujourd'hui 18 h 52 », « 27.11.2026 », « jamais » */
export const usageAgent = (iso: string | null, maintenant = new Date()): string => {
  if (!iso) return t("planche.agents.jamais");
  return memeJour(new Date(iso), maintenant) ? t("planche.agents.aujourdhui", { heure: heureAgent(iso) }) : dateAgent(iso);
};

/** Résumé de « Jetons », section pliée. Avant la première lecture, rien n'est affirmé. */
export const resumeJetons = (jetons: readonly Pick<JetonAgentLu, "expireLe" | "revoqueLe">[] | null, maintenant = Date.now()): string =>
  jetons === null ? t("planche.agents.resume.non-lu")
    : jetons.length === 0 ? t("planche.agents.jetons.aucun")
    : t("planche.agents.jetons.resume", { n: String(jetons.filter((j) => !j.revoqueLe && Date.parse(j.expireLe) > maintenant).length), total: String(jetons.length) });

const MESSAGES_REFUS: Readonly<Record<string, CleMessage>> = {
  invalid_password: "planche.agents.erreur.mot-de-passe",
  too_many_attempts: "planche.agents.erreur.essais",
  authentication_required: "planche.agents.erreur.compte",
  invalid_input: "planche.agents.erreur.champs",
};
const messageRefus = (e: unknown): string => t(e instanceof RefusAgents ? (MESSAGES_REFUS[e.code] ?? "planche.agents.erreur.serveur") : "planche.agents.erreur.serveur");

/** Ce que l'agent a fait, en une ligne du journal. */
export function ligneJournalAgent(e: EvenementAgentLu): string {
  const cle = e.outil === "planche_lire" ? "planche.agents.journal.lire"
    : e.outil === "planche_quantites" ? "planche.agents.journal.quantites"
    : e.outil === "planche_emprises" ? "planche.agents.journal.emprises"
    : e.outil === "planche_presentation_lire" ? "planche.agents.journal.presentation-lire"
    : e.outil === "planche_presentation_proposer" ? "planche.agents.journal.presentation-proposer"
    : e.outil === "planche_selection" ? "planche.agents.journal.selection"
    : e.outil === "planche_capture" ? "planche.agents.journal.capture" : null;
  const quoi = cle ? e.plancheId === null ? t("planche.agents.journal.hors-portee") : t(cle, { planche: e.nomPlanche ?? e.plancheId })
    : e.outil === "planche_lister" ? t("planche.agents.journal.lister") : t("planche.agents.journal.autre", { outil: e.outil ?? "" });
  return e.nomJeton ? `${heureAgent(e.le)} · ${e.nomJeton} : ${quoi}` : `${heureAgent(e.le)} · ${quoi}`;
}

const copier = (texte: string) => {
  void navigator.clipboard?.writeText(texte).catch(() => undefined);
};

export interface PropsPanneauAgents {
  /** Identifiant et nom de la Planche ouverte (portée « cette Planche »). */
  readonly plancheId: string;
  readonly nomPlanche: string;
  readonly picto: PictogrammeRegistre;
  readonly origine: string;
  readonly onFermer: () => void;
  readonly versionVue: number | null;
  readonly incarnationVue?: string | null;
  readonly lectureAssistant: boolean;
  readonly propositions?:Omit<PropsPropositionsAgents,"planche">;
  readonly lireVue: (d:DemandeVueAgent) => Promise<ReponseVueAgent>;
  /** F23.3 bis : accès au compagnon Blender depuis Agents (commande du registre, revue Codex E de #767). */
  readonly blender?: { readonly picto: PictogrammeRegistre; readonly libelle: CleMessage; readonly raccourci: string; readonly ouvrir: () => void };
}

export function PanneauAgents({ plancheId, nomPlanche, picto, origine, onFermer, versionVue, incarnationVue, lireVue,propositions,blender,lectureAssistant }: PropsPanneauAgents) {
  const [revisionPropositions, rafraichirPropositions] = useState(0);
  const [jetons, setJetons] = useState<readonly JetonAgentLu[]>([]);
  const [journal, setJournal] = useState<readonly EvenementAgentLu[]>([]);
  /** Jetons et journal ont été lus au moins une fois : avant, un résumé dit « Non lu », jamais « Aucun ». */
  const [lu, setLu] = useState(false);
  const [nom, setNom] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [toutes, setToutes] = useState(false);
  const [jours, setJours] = useState(String(JOURS_JETON_AGENT.defaut));
  const [cree, setCree] = useState<JetonAgentCree | null>(null);
  const [relais, setRelais] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const [demandes,setDemandes]=useState<readonly DemandeVueAgent[]>([]);
  const [envoiVue,setEnvoiVue]=useState(false);
  const [avisVue,setAvisVue]=useState<string|null>(null);
  useEffect(()=>{
    setDemandes([]);setAvisVue(null);
    if(versionVue===null||!incarnationVue)return;
    const controle=new AbortController();
    let enCours=false;
    const rafraichir=async()=>{
      if(enCours)return;enCours=true;
      try{
        const ds=await apiAgentsPlanche.demandesVue(plancheId,versionVue,incarnationVue,controle.signal);
        if(!controle.signal.aborted)setDemandes(ds.filter(d=>d.expiration>Date.now()));
      }catch{if(!controle.signal.aborted)setDemandes([]);}
      finally{enCours=false;}
    };
    void rafraichir();
    const timer=setInterval(()=>{if(document.visibilityState==="visible")void rafraichir();},8000);
    return ()=>{controle.abort();clearInterval(timer);};
  },[plancheId,versionVue,incarnationVue]);

  const repondre=async(d:DemandeVueAgent,accepter:boolean)=>{
    if(envoiVue||d.version!==versionVue||d.incarnation!==incarnationVue||d.expiration<=Date.now())return;
    setEnvoiVue(true);setAvisVue(null);
    try{
      const r:ReponseVueAgent=accepter?await lireVue(d):{type:"refus"};
      await apiAgentsPlanche.repondreVue(d.id,d.version,d.incarnation,r);
      setDemandes(ds=>ds.filter(e=>e.id!==d.id));
      setAvisVue(t(r.type==="refus"?"planche.agents.vue.non-evaluee":"planche.agents.vue.envoyee"));
    }catch{setAvisVue(t("planche.agents.vue.non-evaluee"));}
    finally{setEnvoiVue(false);}
  };

  const charger = useCallback(async () => {
    try {
      const [j, e] = await Promise.all([apiAgentsPlanche.jetons(), apiAgentsPlanche.journal()]);
      setJetons(j);
      setJournal(e.filter((x) => x.acteur === "agent"));
      setLu(true);
      setErreur(null);
    } catch (e) {
      setErreur(messageRefus(e));
    }
  }, []);
  useEffect(() => {
    void charger();
  }, [charger]);

  const n = Number(jours);
  const joursValides = Number.isInteger(n) && n >= JOURS_JETON_AGENT.min && n <= JOURS_JETON_AGENT.max;
  const peutCreer = nom.trim() !== "" && motDePasse !== "" && joursValides && !occupe;
  const creer = async () => {
    if (!peutCreer) return;
    setOccupe(true);
    try {
      const r = await apiAgentsPlanche.creer(nom.trim(), motDePasse, toutes ? null : plancheId, n);
      setCree(r);
      setNom("");
      setMotDePasse("");
      await charger();
    } catch (e) {
      setErreur(messageRefus(e));
    } finally {
      setOccupe(false);
    }
  };
  const revoquer = async (id: string) => {
    try {
      await apiAgentsPlanche.revoquer(id);
      if (cree?.id === id) setCree(null);
      await charger();
    } catch (e) {
      setErreur(messageRefus(e));
    }
  };
  const portee = (j: Pick<JetonAgentLu, "plancheId" | "nomPlanche">) => (j.plancheId === null ? t("planche.agents.portee.toutes") : j.plancheId === plancheId ? nomPlanche : (j.nomPlanche ?? j.plancheId));
  const adresse = adresseServeurAgents(origine);

  return (
    <section
      className="planche-panneau planche-agents"
      aria-label={t("panneau.agents")}
      data-planche-panneau="agents"
      data-planche-agents
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onFermer();
        }
      }}
    >
      <header className="canevas-panneau-tete">
        <h3>
          <Pictogramme picto={picto} />
          {t("panneau.agents")}
        </h3>
        <button type="button" className="canevas-fermer" onClick={onFermer} aria-label={t("panneau.fermer", { titre: t("panneau.agents") })} data-planche-agents-fermer>
          <IconeSandbox nom="fermer" />
        </button>
      </header>
      <div className="canevas-panneau-corps planche-agents-corps">
        <p className="planche-agents-note">{t("planche.agents.note")}</p>
        {blender&&<p className="planche-agents-acces">
          <button type="button" onClick={blender.ouvrir} title={`${t(blender.libelle)} (${afficherRaccourci(blender.raccourci)})`}
            data-planche-agents-blender data-planche-commande="blender">
            <Pictogramme picto={blender.picto} /> {t(blender.libelle)}
          </button>
        </p>}
        {propositions&&<PanneauPropositionsAgents key={plancheId} planche={plancheId} {...propositions} revisionExterne={revisionPropositions}/>}
        <CatalogueAgents />
      {demandes.length>0&&<section aria-label={t("planche.agents.vue.titre")} data-planche-agents-vue>
          <h4>{t("planche.agents.vue.titre")}</h4>
          {demandes.map(d=><div key={d.id} data-planche-agents-demande={d.id}>
            <p>{t(d.type==="capture"?"planche.agents.vue.demande-capture":"planche.agents.vue.demande-selection",{nom:d.nomJeton})}</p>
            <button type="button" disabled={envoiVue} onClick={()=>void repondre(d,true)} data-planche-agents-autoriser>{t("planche.agents.vue.autoriser")}</button>{" "}
            <button type="button" disabled={envoiVue} onClick={()=>void repondre(d,false)} data-planche-agents-refuser>{t("planche.agents.vue.refuser")}</button>
          </div>)}
        </section>}
        {avisVue&&<p role="status">{avisVue}</p>}

        {cree ? (
          <div className="planche-agents-cree" role="status" data-planche-agents-cree>
            <p>
              <strong>{t("planche.agents.cree.titre", { nom: cree.nom })}</strong> {t("planche.agents.cree.copier")}
            </p>
            <p className="planche-agents-valeur">
              <code translate="no" data-planche-agents-jeton>{cree.jeton}</code>{" "}
              <button type="button" onClick={() => copier(cree.jeton)} data-planche-agents-copier-jeton>{t("planche.agents.copier")}</button>
            </p>
            <p className="planche-agents-avertissement">
              {t("planche.agents.cree.avertissement", { cible: cree.plancheId === null ? t("planche.agents.cree.toutes") : cree.plancheId === plancheId ? nomPlanche : cree.plancheId })}
            </p>
          </div>
        ) : (
          <SectionPliable nom="agents-creer" titre={t("planche.agents.creer.titre")}
            resume={joursValides ? t(n === 1 ? "planche.agents.creer.resume.jour" : "planche.agents.creer.resume", { portee: t(toutes ? "planche.agents.creer.resume.toutes" : "planche.agents.creer.resume.une"), n: String(n) }) : t("planche.agents.creer.resume.a-corriger")}>
            <form
              className="planche-agents-formulaire"
              onSubmit={(e) => {
                e.preventDefault();
                void creer();
              }}
            >
              <label>
                {t("planche.agents.creer.nom")} <input value={nom} maxLength={MAX_NOM_JETON_AGENT} onChange={(e) => setNom(e.target.value)} data-planche-agents-nom />
              </label>
              <label>
                {t("planche.agents.creer.mot-de-passe")} <input type="password" autoComplete="current-password" value={motDePasse} onChange={(e) => setMotDePasse(e.target.value)} data-planche-agents-mot-de-passe />
              </label>
              <fieldset className="planche-agents-portee">
                <legend>{t("planche.agents.creer.portee")}</legend>
                <label>
                  <input type="radio" name="planche-agents-portee" checked={!toutes} onChange={() => setToutes(false)} data-planche-agents-portee="une" /> {t("planche.agents.portee.une", { planche: nomPlanche })}
                </label>
                <label>
                  <input type="radio" name="planche-agents-portee" checked={toutes} onChange={() => setToutes(true)} data-planche-agents-portee="toutes" /> {t("planche.agents.portee.toutes")}
                </label>
              </fieldset>
              <div className="planche-agents-ligne">
                <label>
                  {t("planche.agents.creer.validite")}{" "}
                  <input type="number" min={JOURS_JETON_AGENT.min} max={JOURS_JETON_AGENT.max} step={1} value={jours} onChange={(e) => setJours(e.target.value)} aria-invalid={!joursValides} data-planche-agents-jours />{" "}
                  {t("planche.agents.creer.jours", { min: String(JOURS_JETON_AGENT.min), max: String(JOURS_JETON_AGENT.max) })}
                </label>
                <button type="submit" className="planche-agents-principal" disabled={!peutCreer} data-planche-agents-creer>
                  {t("planche.agents.creer.bouton")}
                </button>
              </div>
            </form>
          </SectionPliable>
        )}

        <SectionPliable nom="agents-jetons" titre={<span id="planche-agents-jetons">{t("planche.agents.jetons.titre")}</span>} resume={resumeJetons(lu ? jetons : null)}>
          {jetons.length === 0 ? (
            <p className="planche-agents-vide">{t("planche.agents.jetons.aucun")}</p>
          ) : (
            <table className="planche-agents-table">
              <thead>
                <tr>
                  <th scope="col">{t("planche.agents.jetons.nom")}</th>
                  <th scope="col">{t("planche.agents.jetons.portee")}</th>
                  <th scope="col">{t("planche.agents.jetons.expire")}</th>
                  <th scope="col">{t("planche.agents.jetons.usage")}</th>
                  <th scope="col"><span className="sr-only">{t("planche.agents.jetons.revoquer")}</span></th>
                </tr>
              </thead>
              <tbody>
                {jetons.map((j) => (
                  <tr key={j.id} className={j.revoqueLe ? "planche-agents-revoque" : cree?.id === j.id ? "planche-agents-nouveau" : undefined} data-planche-agents-ligne={j.id}>
                    <td translate="no">{j.nom}</td>
                    <td>{portee(j)}</td>
                    <td>{j.revoqueLe ? "—" : dateAgent(j.expireLe)}</td>
                    <td>{j.revoqueLe ? t("planche.agents.jetons.revoque-le", { date: dateAgent(j.revoqueLe).slice(0, 5) }) : usageAgent(j.dernierUsageLe)}</td>
                    <td>
                      {!j.revoqueLe && (
                        <button type="button" onClick={() => void revoquer(j.id)} data-planche-agents-revoquer={j.id}>
                          {t("planche.agents.jetons.revoquer")}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </SectionPliable>

        <SectionAssistantIntegre planche={plancheId} version={versionVue ?? null} incarnation={incarnationVue ?? null}
          lecture={lectureAssistant} rafraichirPropositions={() => rafraichirPropositions(n => n + 1)} />

        <SectionPliable nom="agents-brancher" titre={t("planche.agents.brancher.titre")} resume={t("planche.agents.brancher.resume")}>
          <p className="planche-agents-valeur">
            {t("planche.agents.brancher.adresse")} <code translate="no" data-planche-agents-adresse>{adresse}</code>{" "}
            <button type="button" onClick={() => copier(adresse)} data-planche-agents-copier-adresse>{t("planche.agents.copier")}</button>
          </p>
          <p className="planche-agents-valeur">
            {t("planche.agents.brancher.relais")}{" "}
            <button type="button" aria-expanded={relais} onClick={() => setRelais(!relais)} data-planche-agents-relais>{t("planche.agents.brancher.ouvrir")}</button>
          </p>
          {relais && (
            <div className="planche-agents-relais" data-planche-agents-mode-emploi>
              <p>{t("planche.agents.brancher.mode-emploi")}</p>
              <code translate="no">{commandeRelaisLocal(origine)}</code>
            </div>
          )}
        </SectionPliable>

        <SectionPliable nom="agents-journal" titre={t("planche.agents.journal.titre")}
          resume={!lu ? t("planche.agents.resume.non-lu") : journal[0] ? t("planche.agents.journal.resume", { le: usageAgent(journal[0].le) }) : t("planche.agents.journal.aucun")}>
          {journal.length === 0 ? (
            <p className="planche-agents-vide">{t("planche.agents.journal.aucun")}</p>
          ) : (
            <ul className="planche-agents-journal" data-planche-agents-journal>
              {journal.slice(0, 50).map((e) => <li key={e.id}>{ligneJournalAgent(e)}</li>)}
            </ul>
          )}
        </SectionPliable>
        {erreur && <p role="alert" className="planche-agents-erreur" data-planche-agents-erreur>{erreur}</p>}
      </div>
    </section>
  );
}

/** Bouton « Agents » du coin bas droit de la vue (maquettes 1d, 1f) : un clic ouvre ou ferme la boîte. */
export function BoutonAgents({ picto, ouvert, onBasculer }: { readonly picto: PictogrammeRegistre; readonly ouvert: boolean; readonly onBasculer: () => void }) {
  return (
    <button type="button" className="planche-bouton-agents" aria-pressed={ouvert} aria-label={t("panneau.agents")} title={t("panneau.agents")} onClick={onBasculer} data-planche-bouton-agents>
      <Pictogramme picto={picto} />
      <span className="planche-bouton-agents-texte">{t("panneau.agents")}</span>
    </button>
  );
}
