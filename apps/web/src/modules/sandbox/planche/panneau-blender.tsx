import "./panneau-blender.css";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { creerClientBlender, ErreurBlender, type EtatBlender, type ErreurBlenderCode, type CameraBlender } from "./blender-client";

type Libelle = "titre"|"fermer"|"detacher"|"rattacher"|"reouvrir"|"fenetre-refusee"|"detache"|"origine"|"code"|
  "non-appaire"|"appaire"|"connexion-perdue"|"connecter"|"oublier"|"envoyer"|"camera"|"rendre"|"garder"|
  "rapporter"|"pret"|"attente"|"calcul"|"erreur"|"objets"|"moteur"|"image"|"source"|"local"|"proposition"|
  "accepter"|"refuser"|"operation-refusee"|ErreurBlenderCode;
export type PropositionRetourBlender = { readonly objets: number; readonly accepter: () => boolean };

interface Props {
  readonly texte: (l: Libelle) => string;
  readonly origine: string;
  readonly lecture: boolean;
  readonly exporter: () => Uint8Array | null;
  readonly camera: () => CameraBlender | null;
  readonly preparer: (octets: Uint8Array, signal: AbortSignal) => PropositionRetourBlender | Promise<PropositionRetourBlender>;
  readonly garder: (image: Blob) => void;
  readonly fermer: () => void;
}

export function PanneauBlender(p: Props) {
  const [client] = useState(creerClientBlender);
  const [connexion, setConnexion] = useState<"non-appaire"|"appaire"|"connexion-perdue">("non-appaire");
  const [code, setCode] = useState("");
  const [etat, setEtat] = useState<EtatBlender | null>(null);
  const [lancement, lancer] = useState(false);
  const [message, notifier] = useState<Libelle | null>(null);
  const [image, setImage] = useState<{blob: Blob; url: string} | null>(null);
  const [proposition, setProposition] = useState<PropositionRetourBlender | null>(null);
  const [fenetre, setFenetre] = useState<Window | null>(null);
  const [portail, setPortail] = useState<HTMLElement | null>(null);
  const cycle = useRef<AbortController | null>(null);
  const suivi = useRef({image: 0, retour: null as {modele:number; commande:number} | null});
  const fenetreRef = useRef<Window | null>(null);
  const props = useRef(p);
  props.current = p;

  useEffect(() => {
    cycle.current = new AbortController();
    return () => { cycle.current?.abort(); client.oublier(); fenetreRef.current?.close(); };
  }, [client]);
  useEffect(() => () => { if (image) URL.revokeObjectURL(image.url); }, [image]);
  const diagnostic = (e: unknown) => {
    if (e instanceof ErreurBlender && e.code === "portee") return;
    if (e instanceof ErreurBlender && e.code === "deconnecte") {
      setConnexion("connexion-perdue");
      setProposition(null);
    } else notifier(e instanceof ErreurBlender ? e.code : "operation-refusee");
  };
  useEffect(() => {
    if (connexion !== "appaire") return;
    const ac = new AbortController();
    let prochain: ReturnType<typeof setTimeout>;
    const lire = async () => {
      try {
        const e = await client.etat(ac.signal);
        if (ac.signal.aborted) return;
        setEtat(e);
        if (e.revisionImage > suivi.current.image) {
          const blob = await client.image(ac.signal);
          if (ac.signal.aborted) return;
          suivi.current.image = e.revisionImage;
          setImage({blob, url: URL.createObjectURL(blob)});
        }
        const cible = suivi.current.retour;
        if (cible !== null && e.revisionCommande >= cible.commande
          && (e.revisionModele > cible.modele || e.etat === "erreur")) {
          suivi.current.retour = null;
          if (e.revisionModele > cible.modele && !props.current.lecture) {
            const octets = await client.modele(ac.signal);
            if (ac.signal.aborted) return;
            const x = await props.current.preparer(octets, ac.signal);
            if (!ac.signal.aborted && !props.current.lecture) setProposition(x);
          } else notifier("operation-refusee");
        }
      } catch (e) { if (!ac.signal.aborted) diagnostic(e); }
      if (!ac.signal.aborted) prochain = setTimeout(() => void lire(), 500);
    };
    void lire();
    return () => { ac.abort(); clearTimeout(prochain); };
    // diagnostic ne lit pas l’état courant ; props via ref pour ne pas redémarrer le sondage.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, connexion]);

  const action = async (f: (signal: AbortSignal) => Promise<void>) => {
    const s = cycle.current?.signal;
    if (!s || lancement) return;
    lancer(true);
    notifier(null);
    try { await f(s); }
    catch (e) { if (!s.aborted) diagnostic(e); }
    finally { if (!s.aborted) lancer(false); }
  };
  const appairer = (e: FormEvent) => {
    e.preventDefault();
    void action(async s => {
      await client.appairer(code, s);
      if (s.aborted) return;
      setCode("");
      suivi.current = {image: 0, retour: null};
      setConnexion("appaire");
    });
  };
  const oublier = () => {
    client.oublier();
    setConnexion("non-appaire");
    setEtat(null);
    setImage(null);
    setProposition(null);
    suivi.current = {image: 0, retour: null};
  };
  const rattacher = () => {
    fenetreRef.current?.close();
    fenetreRef.current = null;
    setPortail(null);
    setFenetre(null);
  };
  const detacher = () => {
    const f = window.open("", "_blank", "popup,width=560,height=700");
    if (!f || f.closed) { notifier("fenetre-refusee"); return; }
    f.document.title = p.texte("titre");
    f.document.documentElement.lang = document.documentElement.lang;
    f.document.body.style.cssText = "font:16px system-ui,sans-serif;margin:0;background:#f4f5f7;color:#1b2531";
    const racine = f.document.createElement("div");
    f.document.body.appendChild(racine);
    f.addEventListener("pagehide", () => {
      if (fenetreRef.current !== f) return;
      fenetreRef.current = null;
      setPortail(null);
      setFenetre(null);
    }, {once: true});
    fenetreRef.current = f;
    setFenetre(f);
    setPortail(racine);
  };
  const actif = connexion === "appaire";
  const occupe = lancement || etat?.etat === "attente" || etat?.etat === "calcul";
  const commandes = !actif || occupe || p.lecture || etat === null;
  const texte = p.texte;
  const contenu = <section className={portail ? "" : "planche-blender"} aria-label={texte("titre")} data-planche-blender
      style={{boxSizing:"border-box", maxWidth:"100%", overflowWrap:"anywhere", padding:"12px",
        ...(portail ? {} : {maxHeight:"min(75vh, 570px)", overflow:"auto"})}}>
    <header style={{display:"flex", gap:8, flexWrap:"wrap", alignItems:"center"}}>
      <strong style={{marginRight:"auto"}}>{texte("titre")}</strong>
      <button type="button" onClick={fenetre ? rattacher : detacher}>{texte(fenetre ? "rattacher" : "detacher")}</button>
      <button type="button" onClick={p.fermer}>{texte("fermer")}</button>
    </header>
    <p role="status">{texte(connexion)}{actif && etat ? " · " + texte(etat.etat) : ""}</p>
    <p>{texte("local")}</p>
    {!actif && <form onSubmit={appairer}>
      <p>{texte("origine")} <code>{p.origine}</code></p>
      <label>{texte("code")} <input autoComplete="off" value={code} maxLength={8} disabled={lancement || p.lecture}
        onChange={e => setCode(e.target.value)} /></label>
      <button type="submit" disabled={lancement || p.lecture}>{texte("connecter")}</button>
    </form>}
    {actif && <button type="button" onClick={oublier}>{texte("oublier")}</button>}
    {image && <figure style={{margin:"8px 0"}}><img style={{width:"100%", display:"block"}} src={image.url} alt={texte("image")} />
      <figcaption>{texte("source")}</figcaption></figure>}
    {etat && <p>{texte("moteur")} {etat.moteur ?? "—"} · {texte("objets")} {etat.objets}</p>}
    <div style={{display:"flex", flexWrap:"wrap", gap:6}}>
      <button type="button" disabled={commandes} onClick={() => void action(async s => {
        const v = props.current.exporter();
        if (!v) throw new ErreurBlender("format");
        await client.deposer(v, s);
        if (!s.aborted) { setProposition(null); setImage(null); }
      })}>{texte("envoyer")}</button>
      <button type="button" disabled={commandes || !etat?.objets} onClick={() => void action(async s => {
        const c = props.current.camera();
        if (!c) throw new ErreurBlender("format");
        await client.camera(c, s);
      })}>{texte("camera")}</button>
      <button type="button" disabled={commandes || !etat?.objets} onClick={() => void action(s => client.rendre(s))}>{texte("rendre")}</button>
      <button type="button" disabled={!image || p.lecture} onClick={() => image && !props.current.lecture && props.current.garder(image.blob)}>{texte("garder")}</button>
      <button type="button" disabled={commandes || !etat?.objets || suivi.current.retour !== null}
        onClick={() => void action(async s => { if (!etat) return; const commande = await client.rapporter(s); if (!s.aborted) suivi.current.retour = {modele:etat.revisionModele, commande}; })}>{texte("rapporter")}</button>
    </div>
    {message && <p role="alert">{texte(message)}</p>}
    {proposition && <div data-blender-proposition>
      <p>{texte("proposition")} · {texte("objets")} {proposition.objets}</p>
      <button type="button" disabled={p.lecture} onClick={() => {
        const applique = !props.current.lecture && proposition.accepter();
        setProposition(null);
        if (!applique) notifier("portee");
      }}>{texte("accepter")}</button>
      <button type="button" onClick={() => setProposition(null)}>{texte("refuser")}</button>
    </div>}
  </section>;
  return portail ? <>{createPortal(contenu, portail)}<aside className="planche-blender">
    {texte("detache")} <button type="button" onClick={() => fenetre?.focus()}>{texte("reouvrir")}</button>
    <button type="button" onClick={rattacher}>{texte("rattacher")}</button>
  </aside></> : contenu;
}
