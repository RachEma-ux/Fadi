// Récit de Studio 05 (ASP-L13b, maquette visée le 21.12.2026) : éditeur de cartes et lecteur C2 en dialogue.
// Chaque carte réelle cite un objet enregistré (L13a) ; titre et légende sont le texte de l'auteur, affiché comme tel.
// Le lecteur relit chaque référence à l'affichage de sa carte ; un diagramme passe par l'entrée publique GeoData (D6).
import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import {
  ajouterCarteRecit, cartesPresentables, deplacerCarteRecit, estCarteCitable, FORMAT_CARTE_RECIT, MAX_CARTES_RECIT,
  MAX_LEGENDE_RECIT, MAX_TITRE_RECIT, modifierCarteRecit, rattacherCarteRecit, retirerCarteRecit,
  type CarteRecit, type EntreeRecit, type MotifRefusRecit, type OperationRecit, type ReferenceCarteRecit,
} from "@parcours/domain-model";
import { ApercuDiagramme, type EtatApercuDiagramme } from "../../geodata/public/diagramme";
import { IconeRecit, type NomIconeRecit } from "./IconeRecit";
import { MESSAGES_RECIT as M, MOTIFS_RECIT, remplir, type MotifRecit } from "./messages-recit";
import { indexApresGlissement, indexApresTouche, PAS_LECTURE_MS, pasAutomatique } from "./recit-lecteur";
import "./recit-etude.css";

/** Vue courante de Présenter, adossée ou non à un objet enregistré. */
export type VueCouranteRecit =
  | { etat: "disponible"; reference: ReferenceCarteRecit; mode: CarteRecit["mode"]; vue: CarteRecit["vue"]; libelle: string }
  | { etat: "sans_reference" };

/**
 * Relecture d'une situation ou d'un résultat, fournie par l'étude ; le diagramme est relu par GeoData (D6).
 * Une mesure enregistrée (ASP-L15d) donne aussi son aperçu de lecteur et ses faits relus (zone, date).
 */
export type RelectureRecit =
  | { etat: "disponible"; apercu?: ReactNode; apercuLecteur?: ReactNode; faits?: { editeur: string; lecteur: string } }
  | { etat: "indisponible"; motif: MotifRecit };
/** État d'un aperçu affiché : celui du diagramme public (D6), ou celui d'une référence d'étude relue. */
type EtatApercu = EtatApercuDiagramme | { etat: "indisponible"; motif: MotifRecit } | { etat: "disponible"; nom: string; faits?: string };
type ReferenceEtude = Exclude<ReferenceCarteRecit, { genre: "diagramme" }>;

export type RecitEtudeProps = {
  recit: readonly EntreeRecit[];
  modifier(recit: EntreeRecit[]): void;
  vueCourante: VueCouranteRecit;
  relire(reference: ReferenceEtude): Promise<RelectureRecit>;
  /** Appelé avec la carte affichée par le lecteur, puis avec null à la fermeture pour rétablir la vue de l'étude. */
  presenter?(carte: CarteRecit | null): void;
  lectureSeule?: boolean;
};

const nouvelId = () => "carte-" + (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2, 14));
const compte = (n: number) => n === 0 ? M.compteVide : remplir(n === 1 ? M.compteUne : M.comptePlusieurs, n);
function libelleReference(r: ReferenceCarteRecit) {
  if (r.genre === "situation") return remplir(M.genres.situation, r.zone.revision);
  if (r.genre === "diagramme") return remplir(M.genres.diagramme, r.diagramme.revision, r.diagramme.zone.revision);
  return remplir(M.genres.resultat, r.resultat.revision);
}

/**
 * Titre affiché d'une carte : le texte de l'auteur, sinon un libellé par défaut traduit selon le genre.
 * Le libellé par défaut n'est jamais enregistré (décision du coordinateur, 21.12.2026).
 */
function TitreCarte({ carte }: { carte: CarteRecit }) {
  return carte.titre ? <span translate="no">{carte.titre}</span> : <span data-recit-titre-defaut="">{M.titresDefaut[carte.reference.genre]}</span>;
}

/** Nouvelle carte à titre vide pour la vue courante ; sans référence, ajouterCarteRecit refuse (sans_reference). */
export const saisieCarteRecit = (vue: VueCouranteRecit) => vue.etat === "disponible" ? {
  format: FORMAT_CARTE_RECIT, id: nouvelId(), titre: "", legende: "",
  mode: vue.mode, vue: vue.vue, reference: vue.reference,
} : { reference: null };

function Bouton({ icone, children, ...p }: { icone: NomIconeRecit; children: ReactNode } & ComponentProps<"button">) {
  return <button type="button" {...p}><IconeRecit nom={icone} /> {children}</button>;
}

export function RecitEtude({ recit, modifier, vueCourante, relire, presenter, lectureSeule = false }: RecitEtudeProps) {
  const [refus, signaler] = useState<MotifRefusRecit>();
  const [edition, editer] = useState<string>();
  const [lecture, lire] = useState(false);
  const boutonLire = useRef<HTMLButtonElement>(null);
  const retour = useRef<string | undefined>(undefined);
  const presentables = cartesPresentables(recit);
  const appliquer = (op: OperationRecit) => {
    if (op.ok) { signaler(undefined); modifier(op.recit); } else signaler(op.motif);
  };
  const saisie = () => saisieCarteRecit(vueCourante);
  // Retour du focus sur le bouton qui a ouvert l'édition.
  useLayoutEffect(() => {
    if (edition || !retour.current) return;
    document.querySelector<HTMLElement>(`[data-recit-modifier="${CSS.escape(retour.current)}"]`)?.focus();
    retour.current = undefined;
  }, [edition]);
  const enEdition = recit.find((e): e is CarteRecit => estCarteCitable(e) && e.id === edition);
  // Le focus revient sur « Lire le récit » quand le lecteur se ferme, sans attendre une image (P1-1).
  const lecteurOuvert = useRef(false);
  useEffect(() => {
    if (lecture) lecteurOuvert.current = true;
    else if (lecteurOuvert.current) { lecteurOuvert.current = false; boutonLire.current?.focus(); }
  }, [lecture]);
  return <section className="as-recit" aria-label={M.titre}>
    <header className="as-recit-tete"><h3>{M.titre}</h3> <span>{compte(recit.length)}</span></header>
    {recit.length === 0 && <p>{M.vide}</p>}
    <ol className="as-recit-liste">
      {recit.map((e, i) => <CarteEditeur key={estCarteCitable(e) ? e.id : "importee-" + i + "-" + e.titre} entree={e} rang={i}
        dernier={i === recit.length - 1} lectureSeule={lectureSeule} rattachable={vueCourante.etat === "disponible"}
        relire={relire}
        editer={id => { retour.current = id; editer(id); }}
        deplacer={sens => appliquer(deplacerCarteRecit(recit, i, sens))}
        retirer={() => appliquer(retirerCarteRecit(recit, i))}
        rattacher={() => {
          const s = saisie();
          appliquer(rattacherCarteRecit(recit, i, "format" in s ? { ...s, titre: e.titre } : s));
        }} />)}
    </ol>
    <p className="as-recit-courante">{vueCourante.etat === "disponible"
      ? remplir(M.vueCourante, vueCourante.libelle, vueCourante.mode, vueCourante.vue) : M.sansReference}</p>
    <div className="as-recit-actions">
      <Bouton icone="plus" className="as-primary" disabled={lectureSeule || vueCourante.etat !== "disponible" || recit.length >= MAX_CARTES_RECIT}
        onClick={() => appliquer(ajouterCarteRecit(recit, saisie()))}>{M.ajouter}</Bouton>
      <Bouton icone="player-play" ref={boutonLire} disabled={presentables.length === 0} onClick={() => lire(true)}>{M.lire}</Bouton>
    </div>
    {refus && <p role="status" className="as-recit-refus">{M.refus[refus]}</p>}
    {enEdition && <EditionCarte carte={enEdition} rang={recit.indexOf(enEdition) + 1}
      fermer={() => editer(undefined)}
      enregistrer={texte => { appliquer(modifierCarteRecit(recit, enEdition.id, texte)); editer(undefined); }} />}
    {lecture && presentables.length > 0 && <LecteurRecit cartes={presentables} relire={relire}
      presenter={presenter}
      fermer={() => lire(false)} />}
  </section>;
}

function CarteEditeur({ entree, rang, dernier, lectureSeule, rattachable, relire, editer, deplacer, retirer, rattacher }: {
  entree: EntreeRecit; rang: number; dernier: boolean; lectureSeule: boolean; rattachable: boolean;
  relire: RecitEtudeProps["relire"]; editer(id: string): void; deplacer(sens: -1 | 1): void; retirer(): void; rattacher(): void;
}) {
  const citable = estCarteCitable(entree);
  const [faits, recevoirFaits] = useState<string>();
  return <li data-recit-carte={citable ? entree.id : "importee"} className="as-recit-carte">
    <span className="as-recit-rang" aria-hidden="true">{rang + 1}</span>
    <div className="as-recit-vignette">{citable ? <Apercu carte={entree} relire={relire} signaler={e => recevoirFaits(e.etat === "disponible" && "faits" in e ? e.faits : undefined)} /> : <IconeRecit nom="eye-off" taille={24} />}</div>
    <div className="as-recit-corps">
      <h4 data-recit-titre>{citable ? <TitreCarte carte={entree} /> : <span translate="no">{entree.titre}</span>}</h4>
      {citable ? <p className="as-recit-faits">{faits ?? libelleReference(entree.reference)}</p>
        : <p className="as-recit-avis" role="note"><IconeRecit nom="link" /> <strong>{M.importee}</strong><br />{M.importeeTexte}</p>}
      <p className="as-recit-pastilles"><span>{entree.mode}</span> <span>{entree.vue}</span></p>
      {citable && <>
        <p className="as-recit-auteur"><IconeRecit nom="pencil" taille={14} /> {M.texteAuteur}</p>
        <p translate="no" className="as-recit-legende">{entree.legende}</p>
      </>}
      <div className="as-recit-actions">
        {citable ? <>
          <Bouton icone="pencil" disabled={lectureSeule} data-recit-modifier={entree.id} onClick={() => editer(entree.id)}>{M.modifier}</Bouton>
          <Bouton icone="arrow-up" disabled={lectureSeule || rang === 0} onClick={() => deplacer(-1)}>{M.monter}</Bouton>
          <Bouton icone="arrow-down" disabled={lectureSeule || dernier} onClick={() => deplacer(1)}>{M.descendre}</Bouton>
        </> : <Bouton icone="link" disabled={lectureSeule || !rattachable} onClick={rattacher}>{M.rattacher}</Bouton>}
        <Bouton icone="trash" disabled={lectureSeule} onClick={retirer}>{M.retirer}</Bouton>
      </div>
    </div>
  </li>;
}

/** Aperçu d'une carte, relu à chaque montage ; rien n'est affiché d'une référence indisponible. */
function Apercu({ carte, relire, signaler, lecteur = false }: {
  carte: CarteRecit; relire: RecitEtudeProps["relire"]; signaler?(etat: EtatApercu): void; lecteur?: boolean;
}) {
  const r = carte.reference;
  const [relu, recevoir] = useState<RelectureRecit>();
  useEffect(() => {
    if (r.genre === "diagramme") return;
    let actif = true;
    recevoir(undefined);
    signaler?.({ etat: "lecture" });
    relire(r).catch((): RelectureRecit => ({ etat: "indisponible", motif: "indisponible" })).then(v => {
      if (!actif) return;
      recevoir(v);
      signaler?.(v.etat === "disponible"
        ? { etat: "disponible", nom: carte.titre || M.titresDefaut[carte.reference.genre], faits: v.faits?.[lecteur ? "lecteur" : "editeur"] }
        : v);
    });
    return () => { actif = false; };
    // Une relecture par montage de la carte, pas à chaque rendu.
  }, [JSON.stringify(r)]);
  if (r.genre === "diagramme") return <ApercuDiagramme reference={r.diagramme} surEtat={signaler} />;
  if (relu?.etat !== "disponible") return null;
  return <>{(lecteur ? relu.apercuLecteur ?? relu.apercu : relu.apercu) ?? null}</>;
}

function EditionCarte({ carte, rang, fermer, enregistrer }: {
  carte: CarteRecit; rang: number; fermer(): void; enregistrer(texte: { titre: string; legende: string }): void;
}) {
  const dialogue = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [titre, changerTitre] = useState(carte.titre);
  const [legende, changerLegende] = useState(carte.legende);
  useEffect(() => {
    const d = dialogue.current!;
    d.showModal();
    d.querySelector<HTMLInputElement>("input")?.focus();
    return () => d.close();
  }, []);
  const propre = titre.trim();
  const defaut = M.titresDefaut[carte.reference.genre];
  return <dialog ref={dialogue} className="as-recit-dialogue" aria-labelledby={id + "t"} onCancel={e => { e.preventDefault(); fermer(); }}>
    <header><h2 id={id + "t"}>{remplir(M.modifierTitre, rang)}</h2>
      <Bouton icone="x" onClick={fermer}>{M.fermer}</Bouton></header>
    <form method="dialog" onSubmit={e => { e.preventDefault(); enregistrer({ titre: propre, legende }); }}>
      <label>{M.champTitre}<input value={titre} maxLength={MAX_TITRE_RECIT} translate="no" placeholder={defaut} onChange={e => changerTitre(e.target.value)} /></label>
      <small>{remplir(M.compteurTitre, titre.length)}</small>
      <label>{M.texteAuteur}<textarea value={legende} maxLength={MAX_LEGENDE_RECIT} rows={4} translate="no" onChange={e => changerLegende(e.target.value)} /></label>
      <small>{remplir(M.compteurTexte, legende.length)}</small>
      <dl>
        <dt>{M.mode}</dt><dd>{carte.mode}</dd>
        <dt>{M.vue}</dt><dd>{carte.vue}</dd>
        <dt>{M.reference}</dt><dd>{libelleReference(carte.reference)}</dd>
      </dl>
      <p>{M.figesNote}</p>
      <div className="as-recit-actions">
        <button type="submit" className="as-primary"><IconeRecit nom="device-floppy" /> {M.enregistrer}</button>
        <button type="button" data-contexte="formulaire" onClick={fermer}>{M.annuler}</button>
      </div>
    </form>
  </dialog>;
}

const mouvementReduit = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function LecteurRecit({ cartes, relire, presenter, fermer }: {
  cartes: readonly CarteRecit[]; relire: RecitEtudeProps["relire"]; presenter: RecitEtudeProps["presenter"]; fermer(): void;
}) {
  const dialogue = useRef<HTMLDialogElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const id = useId();
  const [index, aller] = useState(0);
  // Chaque affichage d'une carte remonte son aperçu, donc relit sa référence.
  const [affichage, compter] = useState(0);
  const [auto, lancer] = useState(false);
  const [reduit, reduire] = useState(mouvementReduit);
  const [etat, recevoir] = useState<EtatApercu>({ etat: "lecture" });
  const depart = useRef<{ x: number; y: number; id: number } | undefined>(undefined);
  const carte = cartes[Math.min(index, cartes.length - 1)]!;
  const montrer = (i: number, parUtilisateur = true) => {
    if (parUtilisateur) lancer(false);
    if (i === index) return;
    aller(i); compter(n => n + 1); recevoir({ etat: "lecture" });
  };
  const rappel = useRef(presenter);
  rappel.current = presenter;
  useEffect(() => {
    const d = dialogue.current!;
    d.showModal();
    scene.current?.focus();
    const requete = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
    const suivre = () => { reduire(!!requete?.matches); if (requete?.matches) lancer(false); };
    requete?.addEventListener("change", suivre);
    // Seul chemin de restauration : tout démontage du lecteur (Fermer, Échap, retour du navigateur, changement
    // d'onglet ou de route) rétablit le mode et la vue de l'étude (P2-1).
    return () => { requete?.removeEventListener("change", suivre); d.close(); rappel.current?.(null); };
  }, []);
  useEffect(() => { rappel.current?.(carte); }, [carte]);
  // La minuterie ne repart qu'à un changement de carte ou de bascule, pas quand une relecture se termine.
  useEffect(() => {
    if (!auto || reduit) return;
    const minuterie = setTimeout(() => {
      const pas = pasAutomatique(index, cartes.length);
      if (pas.continuer) montrer(pas.index, false); else lancer(false);
    }, PAS_LECTURE_MS);
    return () => clearTimeout(minuterie);
  }, [auto, reduit, index, cartes.length]);
  const indispo = etat.etat === "indisponible" ? etat.motif : undefined;
  const total = cartes.length;
  return <dialog ref={dialogue} className="as-recit-dialogue as-recit-lecteur" aria-labelledby={id + "t"}
    onCancel={e => { e.preventDefault(); fermer(); }}
    onKeyDown={e => {
      const cible = e.target as HTMLElement;
      if (cible.closest("input, textarea, select")) return;
      if ((e.key === " " || e.key === "Enter") && cible.closest("button")) return;
      const i = indexApresTouche(e.key, index, total);
      if (i === null) return;
      e.preventDefault();
      montrer(i);
    }}>
    <header><h2 id={id + "t"}>{remplir(M.lecteur, index + 1, total)}</h2>
      <Bouton icone="x" onClick={fermer}>{M.fermer}</Bouton></header>
    <div ref={scene} tabIndex={-1} className="as-recit-scene" data-recit-lecteur-scene=""
      onPointerDown={e => { if (e.pointerType !== "mouse") depart.current = { x: e.clientX, y: e.clientY, id: e.pointerId }; }}
      onPointerUp={e => {
        const d = depart.current; depart.current = undefined;
        if (!d || d.id !== e.pointerId) return;
        const i = indexApresGlissement(e.clientX - d.x, e.clientY - d.y, index, total);
        if (i !== null) montrer(i);
      }}
      onPointerCancel={() => { depart.current = undefined; }}>
      <h3><TitreCarte carte={carte} /></h3>
      {indispo
        ? <p className="as-recit-avis" role="alert"><IconeRecit nom="alert-triangle" /> <strong>{M.indisponibleTitre}</strong><br />{MOTIFS_RECIT[indispo]}</p>
        : <p className="as-recit-faits" aria-busy={etat.etat === "lecture"}>
          {(etat.etat === "disponible" && "faits" in etat && etat.faits) || libelleReference(carte.reference)}</p>}
      <div className="as-recit-apercu" hidden={!!indispo}>
        <Apercu key={carte.id + ":" + affichage} carte={carte} relire={relire} signaler={recevoir} lecteur />
      </div>
      <p className="as-recit-pastilles"><span>{carte.mode}</span> <span>{carte.vue}</span></p>
      <p className="as-recit-auteur"><IconeRecit nom="pencil" taille={14} /> {M.texteAuteur}</p>
      <p translate="no" className="as-recit-legende">{carte.legende}</p>
    </div>
    <nav className="as-recit-navigation" aria-label={M.acces}>
      <Bouton icone="chevron-left" disabled={index === 0} onClick={() => montrer(index - 1)}>{M.precedent}</Bouton>
      {cartes.map((c, i) => <button key={c.id} type="button" aria-current={i === index ? "step" : undefined}
        onClick={() => montrer(i)}>{i + 1}</button>)}
      <Bouton icone="chevron-right" disabled={index === total - 1} onClick={() => montrer(index + 1)}>{M.suivant}</Bouton>
    </nav>
    <label className="as-recit-auto">
      <button type="button" role="switch" aria-checked={auto && !reduit} disabled={reduit}
        aria-label={reduit ? M.autoCoupee : M.auto} onClick={() => lancer(a => !a)}><span /></button>
      <span>{reduit ? M.autoCoupee : M.auto}</span>
    </label>
    <p className="as-recit-aide as-recit-aide-clavier">{M.clavier}</p>
    <p className="as-recit-aide as-recit-aide-tactile">{M.glisser}</p>
  </dialog>;
}
