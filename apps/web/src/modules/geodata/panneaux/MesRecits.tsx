/**
 * « Mes récits » du volet « Champs et récits » (GWS-521, SU-6b #687) : récits écrits par le compte, visibles de lui seul,
 * enregistrés en base (`/geodata/api/mes-recits`). Chaque enregistrement ajoute une révision figée ; un enregistrement
 * fait ailleurs entre-temps n'est jamais écrasé. Une étape cite des couches servies, dans leur révision du moment : une
 * référence devenue périmée est gardée et signalée, jamais remplacée d'office.
 */
import { octetsRecit, RECIT_OCTETS_MAX, REVISIONS_PAR_RECIT, type ReferenceRecit } from "@parcours/geodata-model";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { memeContenu, reprendreSiInchange, saisiePour } from "../../../lib/saisie-gardee";
import { useUnSeulEnvoi } from "../../../lib/use-saisie-gardee";
import {
  brouillonDepuis, contenuRecit, deplacerEtape, erreurBrouillon, ETAPES_MAX, etapeVide, instantsPossibles, libelleInstant, libelleReference, RECIT_VIDE,
  referencePerimee, TEXTE_ETAPE_MAX, TITRE_MAX,
  type BrouillonEtape, type BrouillonRecit,
} from "../champs-ops";
import { apiMesRecits, ErreurGeoData, type MonRecitRecu, type ResumeChampRecu, type ResumeMonRecitRecu } from "../client";
import { derniereLecture } from "../etat/derniere-lecture";
import { SommairePliable } from "./SommairePliable";

export interface VueCarte { lon: number; lat: number; zoom: number; cap: number }
interface Formulaire { saisie: BrouillonRecit; /** Contenu à l'ouverture ou au dernier enregistrement. */ depart: BrouillonRecit; edite: { id: string; revision: number } | null }
const message = (e: unknown) => (e instanceof ErreurGeoData ? e.message : "Opération impossible.");
const cle = (r: ReferenceRecit) => `${r.sorte}-${r.id}-${r.revision}`;

export function MesRecits(p: {
  champs: readonly ResumeChampRecu[];
  /** Récit affiché par le lecteur du volet. */
  ouvert: string | null;
  vue(): VueCarte | null;
  onOuvrir(r: MonRecitRecu): void;
  onSupprime(id: string): void;
}) {
  const [liste, setListe] = useState<ResumeMonRecitRecu[] | null>(null);
  /** Objet neuf à chaque refus : la même faute répétée est de nouveau amenée à la vue. */
  const [erreur, poserErreur] = useState<{ texte: string } | null>(null);
  const setErreur = useCallback((texte: string | null) => poserErreur(texte === null ? null : { texte }), []);
  /** Volet fermé puis rouvert : un récit commencé et non enregistré est retrouvé (jusqu'à la déconnexion). */
  const [garde] = useState(() => saisiePour<Formulaire | null>("geodata:mon-recit", null, memeContenu));
  const [ouvrage, setOuvrage] = useState<Formulaire | null>(() => garde.etat().saisie);
  const saisie = ouvrage?.saisie ?? null, edite = ouvrage?.edite ?? null;
  const setSaisie = (f: (b: BrouillonRecit) => BrouillonRecit) => setOuvrage((o) => o && { ...o, saisie: f(o.saisie) });
  /** Pliée à l'ouverture, sauf quand un récit commencé est retrouvé. */
  const [deplie, setDeplie] = useState(ouvrage !== null);
  const [annonce, setAnnonce] = useState("");
  const { enCours, lancer } = useUnSeulEnvoi("geodata.mon-recit");
  const formulaire = useRef(0);
  const retourRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (erreur || annonce) retourRef.current?.scrollIntoView({ block: "nearest" }); }, [erreur, annonce]);

  const relire = useMemo(() => derniereLecture(() => apiMesRecits.liste(), (r) => setListe(r.recits), (e) => { setErreur(message(e)); setListe((l) => l ?? []); }), [setErreur]);
  const charger = useCallback(() => relire(), [relire]);
  useEffect(() => { void charger(); }, [charger]);

  const modifie = ouvrage !== null && !memeContenu(ouvrage.saisie, ouvrage.depart);
  useEffect(() => { garde.taper(modifie ? ouvrage : null); }, [garde, modifie, ouvrage]);
  const quitter = () => !modifie || window.confirm("Fermer ce récit sans l'enregistrer ? Ce que vous venez d'écrire sera perdu.");
  const poser = (b: BrouillonRecit | null, e: Formulaire["edite"]) => {
    formulaire.current += 1;
    setOuvrage(b && { saisie: b, depart: b, edite: e }); setErreur(null);
  };
  const lire = async (id: string, suite: (r: MonRecitRecu) => void) => {
    setErreur(null);
    const n = ++formulaire.current;
    try { const r = await apiMesRecits.lire(id); if (n === formulaire.current) suite(r); } catch (e) { setErreur(message(e)); }
  };
  const enregistrer = async () => {
    if (!saisie) return;
    const faute = erreurBrouillon(saisie);
    if (faute) { setErreur(faute); return; }
    setErreur(null); setAnnonce("");
    const envoyee = saisie, n = formulaire.current, contenu = contenuRecit(saisie);
    try {
      const r = await lancer({ edite, contenu }, (demande) => (edite ? apiMesRecits.modifier(edite.id, edite.revision, contenu) : apiMesRecits.creer(contenu, demande)));
      if (!r) return;
      if (n === formulaire.current) {
        const recu = brouillonDepuis(r.recit);
        // Ce qui a été tapé pendant l'envoi reste dans le formulaire, à enregistrer ensuite.
        setOuvrage((o) => o && { edite: { id: r.recit.id, revision: r.revisionCourante }, depart: recu, saisie: reprendreSiInchange(envoyee, recu)(o.saisie) });
        p.onOuvrir(r);
      }
      // La liste relue d'abord : elle pousse le formulaire, l'annonce est amenée à la vue ensuite.
      await charger();
      setAnnonce(`Récit enregistré, révision ${r.revisionCourante}.`);
    } catch (e) {
      if (edite && e instanceof ErreurGeoData && e.statut === 404 && n === formulaire.current) {
        setOuvrage((o) => o && { ...o, edite: null });
        setErreur("Ce récit a été supprimé ailleurs. Votre saisie est gardée ; enregistrez de nouveau pour en faire un nouveau récit.");
        await charger();
        return;
      }
      const courante = e instanceof ErreurGeoData && e.code === "revision_conflict" ? Number(e.corps["revisionCourante"]) : NaN;
      if (!edite || !Number.isInteger(courante) || n !== formulaire.current) { setErreur(message(e)); return; }
      // Rien n'est écrasé : la révision faite ailleurs reste gardée, un nouvel envoi crée la suivante.
      setOuvrage((o) => o && { ...o, edite: { id: edite.id, revision: courante } });
      setErreur(`Ce récit a été enregistré ailleurs entre-temps (révision ${courante}). Votre saisie est gardée ; enregistrez de nouveau pour en faire la révision suivante.`);
    }
  };
  const supprimer = async (r: ResumeMonRecitRecu) => {
    if (!window.confirm(`Supprimer le récit « ${r.titre} » et toutes ses révisions ? Cette action est définitive.`)) return;
    setErreur(null);
    try {
      await apiMesRecits.supprimer(r.id);
      if (edite?.id === r.id) poser(null, null);
      p.onSupprime(r.id);
      setAnnonce("Récit supprimé.");
      await charger();
    } catch (e) { setErreur(message(e)); }
  };

  const changer = (i: number, e: Partial<BrouillonEtape>) => setSaisie((s) => ({ ...s, etapes: s.etapes.map((x, k) => (k === i ? { ...x, ...e } : x)) }));
  const prendreVue = (i: number) => {
    const v = p.vue();
    if (v) changer(i, { vue: { centre: [v.lon, v.lat], zoom: v.zoom, ...(v.cap ? { cap: v.cap } : {}) } });
  };

  // À côté du bouton d'enregistrement tant qu'un récit est ouvert : un refus doit se voir là où l'on a cliqué.
  const retour = <div ref={retourRef}>
    <p className="gd-etat" role="status" data-gd-mes-recits-annonce>{annonce}</p>
    {erreur && <p role="alert" className="gd-alerte" data-gd-mes-recits-erreur>{erreur.texte}</p>}
  </div>;

  const resume = saisie ? "Saisie en cours" : liste === null ? "Chargement…" : liste.length ? `Récits : ${liste.length}` : "Aucun récit enregistré.";
  return <details className="gd-section-etudes" open={deplie} onToggle={(e) => { if (e.target === e.currentTarget) setDeplie(e.currentTarget.open); }} data-gd-mes-recits>
    <SommairePliable icone="books" titre="Mes récits" resume={resume} />
    <div className="gd-section-corps">
    <p className="gd-discret">Visibles de votre compte seul. Chaque enregistrement ajoute une révision.</p>
    <p className="gd-discret" data-gd-mes-recits-revisions>{`Révisions gardées par récit : la première et les ${REVISIONS_PAR_RECIT - 1} plus récentes.`}</p>
    {liste === null && <p className="gd-etat" role="status">Chargement…</p>}
    {liste?.length === 0 && !saisie && <p className="gd-discret" data-gd-mes-recits-vide>Aucun récit enregistré.</p>}
    <ul className="gd-liste">{liste?.map((r) => <li key={r.id} className="gd-carte-couche" aria-current={p.ouvert === r.id ? "true" : undefined} data-gd-mon-recit={r.id}>
      <strong translate="no">{r.titre}</strong>
      <p className="gd-discret"><span>{`Étapes : ${r.etapes}`}</span> · <span>{`révision ${r.revision}`}</span></p>
      <div className="gd-actions">
        <button type="button" disabled={enCours} onClick={() => { if (quitter()) void lire(r.id, (x) => { poser(null, null); p.onOuvrir(x); }); }} data-gd-mon-recit-lire>Lire</button>
        <button type="button" disabled={enCours} onClick={() => { if (quitter()) void lire(r.id, (x) => poser(brouillonDepuis(x.recit), { id: r.id, revision: x.revisionCourante })); }} data-gd-mon-recit-modifier>Modifier</button>
        <button type="button" disabled={enCours} onClick={() => void supprimer(r)} data-gd-mon-recit-supprimer>Supprimer</button>
      </div>
    </li>)}</ul>
    {!saisie && <div className="gd-actions"><button type="button" onClick={() => poser(RECIT_VIDE(), null)} data-gd-mon-recit-nouveau>Nouveau récit</button></div>}
    {!saisie && retour}

    {saisie && <form className="gd-formulaire gd-recit-formulaire" onSubmit={(e) => { e.preventDefault(); void enregistrer(); }} data-gd-mon-recit-formulaire={edite?.id ?? "nouveau"}>
      <label className="gd-champ">Titre du récit
        <input value={saisie.titre} maxLength={TITRE_MAX} onChange={(e) => setSaisie((s) => ({ ...s, titre: e.target.value }))} data-gd-mon-recit-titre />
      </label>
      {saisie.etapes.map((e, i) => {
        const instants = instantsPossibles(e, p.champs);
        const libres = p.champs.filter((c) => !e.references.some((r) => r.id === c.id && r.revision === c.revision));
        return <fieldset key={e.id} data-gd-mon-recit-etape={i}>
          <legend>{`Étape ${i + 1}`}</legend>
          <label className="gd-champ">Titre de l'étape
            <input value={e.titre} maxLength={TITRE_MAX} onChange={(x) => changer(i, { titre: x.target.value })} data-gd-etape-titre />
          </label>
          <label className="gd-champ">Texte
            <textarea rows={4} value={e.texte} maxLength={TEXTE_ETAPE_MAX} onChange={(x) => changer(i, { texte: x.target.value })} data-gd-etape-texte />
          </label>
          {e.references.length > 0 && <ul className="gd-recit-references">{e.references.map((r) => <li key={cle(r)}>
            <span>{libelleReference(r)}</span>
            {referencePerimee(r, p.champs) && <span className="gd-recit-perimee">Révision qui n'est plus servie</span>}
            <button type="button" onClick={() => changer(i, { references: e.references.filter((x) => cle(x) !== cle(r)) })} data-gd-etape-retirer-couche>Retirer la couche</button>
          </li>)}</ul>}
          <label className="gd-champ">Citer une couche
            <select value="" disabled={libres.length === 0} onChange={(x) => {
              const c = p.champs.find((k) => k.id === x.target.value);
              // Une couche n'est citée qu'une fois par étape : sa révision servie remplace celle qui était citée.
              if (c) changer(i, { references: [...e.references.filter((r) => r.sorte !== "champ" || r.id !== c.id), { sorte: "champ", id: c.id, revision: c.revision }] });
            }} data-gd-etape-couche>
              <option value="">{libres.length ? "Choisir une couche" : "Aucune autre couche servie"}</option>
              {libres.map((c) => <option key={c.id} value={c.id}>{libelleReference(c)}</option>)}
            </select>
          </label>
          {(instants.length > 0 || e.instant !== undefined) && <label className="gd-champ">Instant montré
            <select value={e.instant ?? ""} onChange={(x) => changer(i, { instant: x.target.value || undefined })} data-gd-etape-instant>
              <option value="">Non précisé</option>
              {instants.map((t) => <option key={t} value={t}>{libelleInstant(t)}</option>)}
            </select>
          </label>}
          <p className="gd-discret" data-gd-etape-vue={e.vue ? "gardee" : "aucune"}>{e.vue ? "Vue de la carte gardée pour cette étape." : "Aucune vue de la carte pour cette étape."}</p>
          <div className="gd-actions">
            <button type="button" onClick={() => prendreVue(i)} data-gd-etape-prendre-vue>Prendre la vue de la carte</button>
            {e.vue && <button type="button" onClick={() => changer(i, { vue: undefined })} data-gd-etape-retirer-vue>Retirer la vue</button>}
            <button type="button" disabled={i === 0} onClick={() => setSaisie((s) => ({ ...s, etapes: deplacerEtape(s.etapes, i, -1) }))} data-gd-etape-monter>Monter</button>
            <button type="button" disabled={i === saisie.etapes.length - 1} onClick={() => setSaisie((s) => ({ ...s, etapes: deplacerEtape(s.etapes, i, 1) }))} data-gd-etape-descendre>Descendre</button>
            <button type="button" disabled={saisie.etapes.length === 1} onClick={() => setSaisie((s) => ({ ...s, etapes: s.etapes.filter((_, k) => k !== i) }))} data-gd-etape-supprimer>Supprimer l'étape</button>
          </div>
        </fieldset>;
      })}
      <p className="gd-discret" data-gd-mon-recit-taille>{`Taille du récit : ${Math.ceil(octetsRecit(contenuRecit(saisie)) / 1000)} ko sur ${RECIT_OCTETS_MAX / 1000} ko au plus.`}</p>
      <div className="gd-actions">
        <button type="button" disabled={saisie.etapes.length >= ETAPES_MAX} onClick={() => setSaisie((s) => ({ ...s, etapes: [...s.etapes, etapeVide()] }))} data-gd-mon-recit-ajouter-etape>Ajouter une étape</button>
        <button type="submit" disabled={enCours} data-gd-mon-recit-enregistrer>Enregistrer le récit</button>
        <button type="button" onClick={() => { if (quitter()) poser(null, null); }} data-gd-mon-recit-fermer>Fermer</button>
      </div>
      {retour}
    </form>}
    </div>
  </details>;
}
