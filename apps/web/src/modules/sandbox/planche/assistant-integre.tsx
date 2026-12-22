import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { NOMBRES } from "../../../lib/i18n";
import { t, type CleMessage } from "../messages";
import { heureDeReprise } from "./assistant-reprise";
import { assistantClient as client, ErreurAssistant, type DemandeAssistant, type ProjetAssistant } from "./assistant-client";
import "./assistant-integre.css";

type CleAssistant = Extract<CleMessage, `planche.agents.assistant.${string}`> extends `planche.agents.assistant.${infer Nom}` ? Nom : never;
const tr = (nom: CleAssistant, params?: Record<string, string>) => t(`planche.agents.assistant.${nom}`, params);
const erreursConnues: Partial<Record<string, CleAssistant>> = {
  assistant_apercu_perime: "perime", assistant_projet_interdit: "interdit", assistant_non_configure: "non-configure",
  assistant_transfert_refuse: "refuse", assistant_service_indisponible: "indisponible",
  quota_exceeded: "quota", assistant_quota_non_configure: "quota-absent", not_found: "refuse",
};
type Apercu = Awaited<ReturnType<typeof client.apercu>>;
type Sortie = Awaited<ReturnType<typeof client.generer>>;
type Etat = Awaited<ReturnType<typeof client.etat>>;
type Administration = Awaited<ReturnType<typeof client.reglages>>;
type Entree = { planche: string; version: number | null; incarnation: string | null; lecture: boolean; rafraichirPropositions: () => void };

function Chevron({ ouvert }: { ouvert: boolean }) {
  // Tabler Icons, chevron-down et chevron-right. Le SVG reste décoratif.
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={ouvert ? "M6 9l6 6l6 -6" : "M9 6l6 6l-6 6"} /></svg>;
}
const cout = (centimes: number) => new Intl.NumberFormat(NOMBRES, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(centimes / 100);
const message = (err: unknown) => {
  const code = err instanceof ErreurAssistant ? err.code : "";
  if (code === "quota_exceeded" && err instanceof ErreurAssistant && err.reessayerDansS !== null)
    return tr("quota-apres", { heure: heureDeReprise(new Date(), err.reessayerDansS) });
  return tr(Object.hasOwn(erreursConnues, code) ? erreursConnues[code] ?? "erreur" : "erreur");
};

export function SectionAssistantIntegre(props: Entree) {
  const [ouvert, setOuvert] = useState(false);
  const id = useId();
  return <section className="planche-assistant" data-planche-assistant>
    <h4><button type="button" className="planche-assistant-bascule" id={id + "-titre"} aria-expanded={ouvert} aria-controls={id} onClick={() => setOuvert(!ouvert)}>
      <Chevron ouvert={ouvert} />{tr("titre")}
    </button></h4>
    <div id={id} role="region" hidden={!ouvert} aria-labelledby={id + "-titre"}>
      {ouvert && <Assistant key={JSON.stringify([props.planche, props.version, props.incarnation, props.lecture])} {...props} />}
    </div>
  </section>;
}

function Assistant({ planche, version, incarnation, lecture, rafraichirPropositions }: Entree) {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [projets, setProjets] = useState<ProjetAssistant[]>([]);
  const [projet, setProjet] = useState("");
  const [texte, setTexte] = useState("");
  const [classe, setClasse] = useState<DemandeAssistant["classification"] | "">("");
  const [revue, setRevue] = useState<{ engagement: Apercu; demande: DemandeAssistant } | null>(null);
  const [accord, setAccord] = useState(false);
  const [sortie, setSortie] = useState<Sortie | null>(null);
  const [details, setDetails] = useState(false);
  const [erreur, setErreur] = useState("");
  const [actif, setActif] = useState(false);
  const generation = useRef(0), verrou = useRef(false), nonce = useRef<string | null>(null);
  const id = useId();
  const pret = !lecture && version !== null && !!incarnation;
  useEffect(() => {
    let vivant = true;
    void client.etat().then(e => { if (vivant) setEtat(e); }).catch(err => { if (vivant) setErreur(message(err)); });
    return () => { vivant = false; };
  }, []);
  useEffect(() => {
    if (!pret || !etat?.configure) return;
    let vivant = true;
    void client.projets().then(v => { if (vivant) setProjets(v); }).catch(err => { if (vivant) setErreur(message(err)); });
    return () => { vivant = false; };
  }, [pret, etat?.configure]);
  useEffect(() => {
    const retirer = () => {
      generation.current++;
      if (nonce.current) void client.refuser(nonce.current).catch(() => {});
      nonce.current = null;
    };
    const quitter = () => {
      retirer();
      verrou.current = false;
      setAccord(false); setRevue(null); setActif(false);
    };
    window.addEventListener("pagehide", quitter);
    return () => { window.removeEventListener("pagehide", quitter); retirer(); };
  }, []);
  const terminer = (tour: number) => {
    if (generation.current === tour) { verrou.current = false; setActif(false); }
  };
  const preparer = async (e: FormEvent) => {
    e.preventDefault();
    if (verrou.current || !etat?.configure || !pret || version === null || !incarnation || !projet || !classe || !texte.trim()) return;
    verrou.current = true; setActif(true); setSortie(null); setErreur(""); setDetails(false);
    const tour = ++generation.current, demande = { planche, version, incarnation, projet, classification: classe, texte };
    try {
      const engagement = await client.apercu(demande);
      if (generation.current !== tour) { void client.refuser(engagement.apercu).catch(() => {}); return; }
      nonce.current = engagement.apercu;
      setAccord(false); setRevue({ engagement, demande });
    } catch (err) { if (generation.current === tour) setErreur(message(err)); }
    finally { terminer(tour); }
  };
  const refuser = () => {
    if (nonce.current) void client.refuser(nonce.current).catch(() => {});
    nonce.current = null;
    setAccord(false); setRevue(null);
  };
  const generer = async () => {
    if (verrou.current || !accord || !revue || !nonce.current) return;
    verrou.current = true; setActif(true); setErreur("");
    const tour = ++generation.current, n = nonce.current;
    // L'accord est utilisable une seule fois, même en cas de réponse réseau perdue.
    nonce.current = null; setAccord(false); setRevue(null);
    try {
      const resultat = await client.generer(revue.demande, n);
      if (generation.current === tour) {
        setSortie(resultat);
        if (resultat.propositionEnAttente) rafraichirPropositions();
      }
    } catch (err) { if (generation.current === tour) setErreur(message(err)); }
    finally { void client.refuser(n).catch(() => {}); terminer(tour); }
  };
  const revoirPropositions = () => {
    const section = document.querySelector<HTMLElement>("[data-planche-agents-propositions]");
    const titre = section?.querySelector<HTMLElement>("h3") ?? section;
    if (titre) { titre.tabIndex = -1; titre.focus(); }
  };
  return <div className="planche-assistant-corps" aria-busy={actif}>
    {!etat && !erreur && <p role="status">{tr("chargement")}</p>}
    {etat && !etat.configure && <p role="status">{tr("non-configure")}</p>}
    {etat?.configure && !pret && <p role="status">{tr("enregistrer")}</p>}
    {etat?.configure && pret && !revue && <form onSubmit={e => void preparer(e)} className="planche-assistant-formulaire">
      <p>{tr("introduction")}</p>
      <label>{tr("projet")}<select data-planche-assistant-projet required disabled={actif} value={projet} onChange={e => setProjet(e.target.value)}>
        <option value="">{tr("choisir")}</option>
        {projets.map(p => <option value={p.id} key={p.id} translate="no">{p.name}</option>)}
      </select></label>
      <label>{tr("classification")}<select data-planche-assistant-classification required disabled={actif} value={classe} onChange={e => setClasse(e.target.value as typeof classe)}>
        <option value="">{tr("choisir")}</option><option value="publique">{tr("publique")}</option><option value="interne">{tr("interne")}</option>
      </select></label>
      <label>{tr("demande")}<textarea required maxLength={700} disabled={actif} value={texte} onChange={e => setTexte(e.target.value)} /></label>
      <button type="submit" disabled={actif || !projet || !classe || !texte.trim()}>{tr("preparer")}</button>
    </form>}
    {revue && <section aria-labelledby={id + "-accord"} data-planche-assistant-apercu>
      <h5 id={id + "-accord"}>{tr("controle")}</h5>
      <dl><dt>{tr("donnees")}</dt><dd className="planche-assistant-texte" translate="no">{revue.engagement.texte}</dd>
        <dt>{tr("projet")}</dt><dd translate="no">{revue.engagement.projet}</dd>
        <dt>{tr("classification")}</dt><dd>{tr(revue.engagement.classification)}</dd>
        <dt>{tr("destination")}</dt><dd translate="no">{revue.engagement.destinataire}</dd>
        <dt>{tr("conservation")}</dt><dd>{tr("minutes", { nombre: String(revue.engagement.retentionMinutes) })}</dd>
        <dt>{tr("plafond")}</dt><dd>{cout(revue.engagement.plafondCentimes)} {revue.engagement.devise}</dd></dl>
      <label className="planche-assistant-accord"><input type="checkbox" checked={accord} onChange={e => setAccord(e.target.checked)} />{tr("accord")}</label>
      <div className="planche-assistant-actions">
        <button type="button" onClick={refuser}>{tr("refuser")}</button>
        <button type="button" disabled={!accord || actif} onClick={() => void generer()}>{tr("envoyer")}</button>
      </div>
    </section>}
    {actif && <p role="status">{tr("encours")}</p>}
    {erreur && <p role="alert">{erreur}</p>}
    {sortie && <section data-planche-assistant-resultat>
      <h5>{tr("resultat")}</h5><p className="planche-assistant-texte" translate="no">{sortie.texte}</p>
      <button type="button" className="planche-assistant-bascule" aria-expanded={details} aria-controls={id + "-effets"} onClick={() => setDetails(!details)}><Chevron ouvert={details} />{tr("hypotheses")}</button>
      <div id={id + "-effets"} hidden={!details}>
        {sortie.hypotheses.length > 0 ? <ul translate="no">{sortie.hypotheses.map((h, n) => <li key={n}>{h}</li>)}</ul> : <p>{tr("aucune")}</p>}
        <p>{tr("aucune-modification")}</p>
      </div>
      {sortie.propositionEnAttente && <button type="button" onClick={revoirPropositions}>{tr("proposition")}</button>}
    </section>}
    {etat?.administration && <Reglages onChange={() => { refuser(); setSortie(null); void client.etat().then(setEtat).catch(err => { setEtat(null); setErreur(message(err)); }); }} actif={actif} />}
  </div>;
}

function Reglages({ onChange, actif }: { onChange: () => void; actif: boolean }) {
  const [d, setD] = useState<Administration | null>(null), [erreur, setErreur] = useState(""), [attente, setAttente] = useState(false);
  const [service, setService] = useState(""), [plafond, setPlafond] = useState(""), [devise, setDevise] = useState(""), [retention, setRetention] = useState("");
  const tour = useRef(0);
  useEffect(() => {
    const n = ++tour.current;
    void client.reglages().then(v => {
      if (tour.current !== n) return;
      setD(v); setService(v.reglages?.service ?? ""); setPlafond(v.reglages ? (v.reglages.plafondCentimes / 100).toFixed(2) : "");
      setDevise(v.reglages?.devise ?? ""); setRetention(v.reglages ? String(v.reglages.retentionMinutes) : "");
    }).catch(err => { if (tour.current === n) setErreur(message(err)); });
    return () => { tour.current++; };
  }, []);
  const centimes = /^\d+(?:[.,]\d{1,2})?$/.test(plafond) ? Math.round(Number(plafond.replace(",", ".")) * 100) : NaN;
  const valide = !!d?.services.some(s => s.id === service) && /^[A-Z]{3}$/.test(devise) && /^[1-9]\d*$/.test(retention) && Number.isSafeInteger(centimes) && centimes >= 0;
  const sauver = async (effacer: boolean) => {
    if (attente || actif || (!effacer && !valide)) return;
    const n = ++tour.current, r = effacer ? null : { service, plafondCentimes: centimes, devise, retentionMinutes: Number(retention) };
    setAttente(true); setErreur("");
    try {
      await client.sauvegarder(r);
      if (tour.current !== n) return;
      setD(v => v && ({ ...v, reglages: r }));
      if (!r) { setService(""); setPlafond(""); setDevise(""); setRetention(""); }
      onChange();
    } catch (err) { if (tour.current === n) setErreur(message(err)); }
    finally { if (tour.current === n) setAttente(false); }
  };
  return <form className="planche-assistant-formulaire" data-planche-assistant-administration onSubmit={e => { e.preventDefault(); void sauver(false); }}>
    <h5>{tr("administration")}</h5><p>{tr("bdd")}</p>
    {d && !d.quotaConfigure && <p role="alert" data-planche-assistant-quota-absent>{tr("quota-absent")}</p>}
    {d && <fieldset disabled={attente || actif}>
      {!d.services.length && <p>{tr("aucun-service")}</p>}
      <label>{tr("service")}<select required value={service} onChange={e => setService(e.target.value)}>
        <option value="">{tr("choisir")}</option>
        {d.services.map(s => <option value={s.id} key={s.id}>{s.destinataire}</option>)}
      </select></label>
      <label>{tr("plafond")}<input required inputMode="decimal" value={plafond} onChange={e => setPlafond(e.target.value)} /></label>
      <label>{tr("devise")}<input required maxLength={3} autoCapitalize="characters" value={devise} onChange={e => setDevise(e.target.value.toUpperCase())} /></label>
      <label>{tr("retention")}<input required inputMode="numeric" placeholder={tr("non-declaree")} value={retention} onChange={e => setRetention(e.target.value)} /></label>
      <div className="planche-assistant-actions"><button disabled={!valide}>{tr("sauver")}</button>{d.reglages && <button type="button" onClick={() => void sauver(true)}>{tr("effacer")}</button>}</div>
    </fieldset>}
    {erreur && <p role="alert">{erreur}</p>}
  </form>;
}
