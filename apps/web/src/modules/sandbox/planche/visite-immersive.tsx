import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { construireGrapheVisite, niveauxTries, type Modele, type ParcoursVisite } from "@parcours/sandbox-planche-model";
import {
  avancerVisite, commencerVisite, franchirVisite, guiderVisite,
  type EtatImmersif, type MotifImmersif, type PointImmersif,
} from "../../../lib/moteur-3d/navigation-immersive";
import { avancerLecture, directionLecture, norme, pointsGuide, somme, type CurseurLecture } from "../../../lib/moteur-3d/lecture-immersive";
import { t, type CleMessage } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { DesignerVisite } from "./designer-visite";

type Mode = "libre" | "guidee";

export interface CameraVisite {
  readonly sol: PointImmersif;
  readonly hauteurOeil: number;
  readonly direction: PointImmersif;
}

export interface HoteVisitePlanche {
  readonly zone: HTMLElement;
  readonly hauteurOeil: number;
  readonly etatTravaux?: "existant" | "projete";
  placer(camera: CameraVisite): void;
  ouvrirLecteur(): void;
  restaurer(): void;
  regarder(dx: number, dy: number): void;
  direction(): PointImmersif;
  /** Même conversion pixel/mètre que l'outil Marcher. */
  deplacement(pixels: number): PointImmersif;
}

interface Props {
  readonly modele: Modele;
  readonly hote: HoteVisitePlanche;
  readonly onQuitter: () => void;
  readonly onEnregistrerParcours?: (revision: Modele, parcours: ParcoursVisite) => Modele | null;
}

const ICONES = {
  libre: "walk",
  guidee: "route",
  preparer: "route",
  demarrer: "player-play",
  pause: "player-pause",
  avancer: "arrow-up",
  reculer: "arrow-down",
  quitter: "x",
} as const;

const picto = (nom: keyof typeof ICONES) => <Pictogramme picto={{ nom: ICONES[nom], source: "tabler", teinte: "camera" }} />;

const MOTIFS_VISITE: Readonly<Record<MotifImmersif, CleMessage>> = {
  "revision-modifiee": "planche.visite.motif.revision",
  "local-indisponible": "planche.visite.motif.local",
  "hauteur-indisponible": "planche.visite.motif.hauteur",
  "hors-circulation": "planche.visite.motif.circulation",
  obstacle: "planche.visite.motif.obstacle",
  "passage-indisponible": "planche.visite.motif.raccord",
  "destination-inaccessible": "planche.visite.motif.destination",
};

const MOTIFS_MODELE = {
  "contour-indisponible": "planche.visite.motif.contour",
  "niveau-absent": "planche.visite.motif.niveau",
  "hauteur-absente": "planche.visite.motif.hauteur",
  "baie-non-traversable": "planche.visite.motif.baie",
  "geometrie-indisponible": "planche.visite.motif.geometrie",
  "raccord-indisponible": "planche.visite.motif.raccord",
  "raccord-ambigu": "planche.visite.motif.ambigu",
} satisfies Record<string, CleMessage>;

export function VisiteImmersive({ modele, hote, onQuitter, onEnregistrerParcours }: Props) {
  const titre = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const fermer = useRef<HTMLButtonElement>(null);
  const preparer = useRef<HTMLButtonElement>(null);
  const retourDesigner = useRef(false);
  const [designer, setDesigner] = useState(false);
  const [apercu, setApercu] = useState(false);
  useEffect(() => {
    if (!designer && retourDesigner.current) {
      retourDesigner.current = false;
      preparer.current?.focus({ preventScroll: true });
    }
  }, [designer]);
  const sortieDesigner = useRef<((geste: "echap" | "quitter") => void) | null>(null);
  const quitter = (geste: "echap" | "quitter") => (sortieDesigner.current ?? onQuitter)(geste);
  const geste = useRef<{ id: number; x: number; y: number } | null>(null);
  const graphe = useMemo(() => construireGrapheVisite(modele, { etat: hote.etatTravaux, hauteurOeil: hote.hauteurOeil }), [modele, hote.etatTravaux, hote.hauteurOeil]);
  const niveaux = useMemo(() => niveauxTries(modele), [modele]);
  const [mode, setMode] = useState<Mode>("libre");
  const [niveauChoisi, setNiveauChoisi] = useState("");
  const [departChoisi, setDepartChoisi] = useState("");
  const [destinationChoisie, setDestinationChoisie] = useState("");
  const [motif, setMotif] = useState<CleMessage | null>(null);
  const [session, setSession] = useState<Mode | null>(null);
  const [interrompue, setInterrompue] = useState(false);
  const [pause, setPause] = useState(false);
  const [terminee, setTerminee] = useState(false);
  const [appui, setAppui] = useState("");
  const courant = useRef<EtatImmersif | null>(null);
  const revision = useRef(graphe);
  const grapheCourant = useRef(graphe);
  grapheCourant.current = graphe;
  const lecture = useRef<CurseurLecture & { arrivee: EtatImmersif; reprendreLibre: boolean } | null>(null);
  const appuiAffiche = useRef("");
  const commande = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const d = dialog.current;
    const zone = hote.zone;
    const fenetre = zone.ownerDocument.defaultView;
    if (!d || !fenetre) return;
    const positionner = () => {
      const { x, y, width, height } = zone.getBoundingClientRect();
      Object.assign(d.style, { left: x + "px", top: y + "px", width: width + "px", height: height + "px" });
    };
    positionner();
    d.showModal();
    fermer.current?.focus({ preventScroll: true });
    const Observateur = (fenetre as Window & typeof globalThis).ResizeObserver;
    const observateur = Observateur ? new Observateur(positionner) : null;
    observateur?.observe(zone);
    fenetre.addEventListener("resize", positionner);
    fenetre.addEventListener("scroll", positionner, true);
    return () => {
      observateur?.disconnect();
      fenetre.removeEventListener("resize", positionner);
      fenetre.removeEventListener("scroll", positionner, true);
      if (d.open) d.close();
    };
  }, [hote]);

  useEffect(() => {
    if (graphe === revision.current) return;
    revision.current = graphe;
    if (!courant.current) return;
    lecture.current = null;
    setInterrompue(true);
    setMotif("planche.visite.motif.revision");
  }, [graphe]);

  useEffect(() => {
    if (session) commande.current?.focus({ preventScroll: true });
  }, [session]);

  const noterAppui = useCallback((id: string) => {
    if (appuiAffiche.current === id) return;
    appuiAffiche.current = id;
    setAppui(id);
  }, []);

  useEffect(() => {
    const fenetre = hote.zone.ownerDocument.defaultView;
    if (session !== "guidee" || pause || interrompue || terminee || !fenetre) return;
    const reduire = fenetre.matchMedia("(prefers-reduced-motion: reduce)");
    let id = 0;
    let precedent: number | null = null;
    const image = (temps: number) => {
      const l = lecture.current;
      if (!l || l.arrivee.monde !== grapheCourant.current) return;
      const pixels = precedent === null ? 0 : Math.max(0, temps - precedent);
      precedent = temps;
      const { direction, dernierPoint, arrivee } = avancerLecture(l, norme(hote.deplacement(pixels)), (id) => {
        if (graphe.locaux.some((local) => local.id === id)) noterAppui(id);
      });
      const affichage = reduire.matches && !arrivee ? dernierPoint : l.sol;
      if (direction && affichage) hote.placer({ sol: affichage, direction, hauteurOeil: l.arrivee.hauteurOeil });
      if (arrivee) {
        courant.current = l.arrivee;
        noterAppui(l.arrivee.appui);
        lecture.current = null;
        if (l.reprendreLibre) setSession("libre");
        else setTerminee(true);
        return;
      }
      id = fenetre.requestAnimationFrame(image);
    };
    id = fenetre.requestAnimationFrame(image);
    return () => fenetre.cancelAnimationFrame(id);
  }, [graphe, hote, interrompue, noterAppui, pause, session, terminee]);

  const niveauxChoisis = niveaux.filter((n) => graphe.locaux.some((local) => local.niveau === n.id));
  const niveau = niveauxChoisis.some((n) => n.id === niveauChoisi) ? niveauChoisi : niveauxChoisis[0]?.id ?? "";
  const candidats = graphe.locaux.filter((local) => local.niveau === niveau);
  const depart = candidats.some((l) => l.id === departChoisi) ? departChoisi : candidats[0]?.id ?? "";
  const destinations = graphe.locaux.filter((l) => l.id !== depart);
  const destination = destinations.some((l) => l.id === destinationChoisie) ? destinationChoisie : destinations[0]?.id ?? "";
  const nomLocal = (id: string) => modele.annotations?.locaux?.[id]?.nom ?? id;
  const nomNiveau = (id: string) => modele.annotations?.niveaux?.[id]?.nom ?? id;

  const demarrer = () => {
    const valeur = commencerVisite(graphe, depart, hote.hauteurOeil);
    if (!valeur.ok) {
      setMotif(MOTIFS_VISITE[valeur.motif]);
      return;
    }
    const etat = valeur.valeur;
    if (mode === "guidee") {
      const trajet = guiderVisite(graphe, etat, destination);
      if (!trajet.ok) {
        setMotif(MOTIFS_VISITE[trajet.motif]);
        return;
      }
      lecture.current = { images: pointsGuide(trajet.valeur), indice: 0, sol: etat.sol, arrivee: trajet.valeur.arrivee, reprendreLibre: false };
    }
    const direction = (lecture.current && directionLecture(lecture.current)) || hote.deplacement(1);
    courant.current = etat;
    noterAppui(etat.appui);
    hote.placer({ sol: etat.sol, direction, hauteurOeil: etat.hauteurOeil });
    setMotif(null);
    setInterrompue(false);
    setTerminee(false);
    setPause(false);
    setSession(mode);
  };

  const deplacer = (pixels: number) => {
    const etat = courant.current;
    if (!etat || session !== "libre" || interrompue) return;
    const mouvement = hote.deplacement(pixels);
    const resultat = avancerVisite(graphe, etat, somme(etat.sol, mouvement));
    if (!resultat.ok) {
      setMotif(MOTIFS_VISITE[resultat.motif]);
      return;
    }
    courant.current = resultat.valeur;
    noterAppui(resultat.valeur.appui);
    hote.placer({ sol: resultat.valeur.sol, direction: hote.direction(), hauteurOeil: etat.hauteurOeil });
    setMotif(null);
  };

  const franchir = (id: string) => {
    const etat = courant.current;
    if (!etat || session !== "libre" || interrompue) return;
    const trajet = franchirVisite(graphe, etat, id);
    if (!trajet.ok) {
      setMotif(MOTIFS_VISITE[trajet.motif]);
      return;
    }
    lecture.current = { images: pointsGuide(trajet.valeur), indice: 0, sol: etat.sol, arrivee: trajet.valeur.arrivee, reprendreLibre: true };
    setMotif(null);
    setTerminee(false);
    setPause(false);
    setSession("guidee");
  };

  const clavier = (e: KeyboardEvent<HTMLDialogElement>) => {
    e.stopPropagation();
    if (e.key === "Escape" && !e.defaultPrevented) {
      // Prise ici : un second Échap sans autre geste ferme la fenêtre du navigateur sans passer par `cancel`.
      e.preventDefault();
      quitter("echap");
      return;
    }
    if (session !== "libre" || interrompue || !(e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight")) return;
    if ((e.target as Element | null)?.closest?.("select")) return;
    const hauteur = commande.current?.getBoundingClientRect().height;
    if (!hauteur) return;
    e.preventDefault();
    if (e.key === "ArrowUp" || e.key === "ArrowDown") deplacer(e.key === "ArrowUp" ? hauteur : -hauteur);
    else hote.regarder(e.key === "ArrowRight" ? hauteur : -hauteur, 0);
  };
  const tourner = (e: PointerEvent<HTMLDivElement>) => {
    if (session !== "libre" || interrompue || geste.current?.id !== e.pointerId) return;
    hote.regarder(e.clientX - geste.current.x, e.clientY - geste.current.y);
    geste.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const marcher = (sens: number) => (e: MouseEvent<HTMLButtonElement>) => deplacer(sens * e.currentTarget.getBoundingClientRect().height);
  const localCourant = graphe.locaux.find((l) => l.id === appui);
  const liaisonsVerticales = graphe.liaisons.filter((l) => (l.genre === "escalier" || l.genre === "rampe") && (l.de === appui || l.vers === appui));
  const motifInitial = !session && !depart
    ? MOTIFS_MODELE[graphe.indisponibilites.find((x) => x.genre === "local")?.motif ?? "contour-indisponible"]
    : !session && mode === "guidee" && !destination ? MOTIFS_VISITE["destination-inaccessible"] : null;

  return (
    <dialog ref={dialog} className="planche-visite-immersive" aria-labelledby={titre} data-planche-visite={designer ? "parcours" : session ?? "preparation"}
      onCancel={(e) => { e.preventDefault(); quitter("echap"); }} onKeyDown={clavier}>
      {session === "libre" && (
        <div className="planche-visite-rotation" aria-hidden="true"
          onPointerDown={(e) => {
            if (interrompue || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            geste.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          }}
          onPointerMove={tourner} onLostPointerCapture={() => { geste.current = null; }} />
      )}
      <section className="planche-visite-panneau">
        <header>
          <h3 id={titre}>{t(apercu ? "planche.visite.designer.titre-apercu" : designer ? "planche.visite.designer.preparer" : "commande.visite-virtuelle")}</h3>
          <button ref={fermer} type="button" onClick={() => quitter("quitter")} data-planche-visite-quitter>{picto("quitter")}{t("planche.visite.quitter")}</button>
        </header>
        {designer ? (
          <DesignerVisite modele={modele} graphe={graphe} niveaux={niveaux} hote={hote} motifs={MOTIFS_VISITE}
            motifVide={graphe.locaux.length ? null : Object.keys(modele.annotations?.locaux ?? {}).length ? motifInitial : "planche.visite.designer.sans-local"}
            onApercu={setApercu} onQuitter={onQuitter} sortie={sortieDesigner} onEnregistrer={onEnregistrerParcours} onAnnuler={() => {
              retourDesigner.current = true;
              setDesigner(false);
            }} />
        ) : session === null ? (
          <>
            <div role="group" aria-label={t("planche.visite.mode")}>
              <button type="button" aria-pressed={mode === "libre"} onClick={() => { setMode("libre"); setMotif(null); }}>
                {picto("libre")}{t("planche.visite.libre")}
              </button>
              <button type="button" aria-pressed={mode === "guidee"} onClick={() => { setMode("guidee"); setMotif(null); }}>
                {picto("guidee")}{t("planche.visite.guidee")}
              </button>
            </div>
            {(onEnregistrerParcours || modele.annotations?.parcoursVisite) && (
              <button ref={preparer} type="button" className="planche-parcours-principal" data-planche-parcours-ouvrir
                onClick={() => { setMotif(null); setDesigner(true); }}>
                {picto("preparer")}{t("planche.visite.designer.preparer")}
              </button>
            )}
            <label>
              {t("planche.visite.niveau")}
              <select value={niveau} disabled={!niveau} onChange={(e) => { setNiveauChoisi(e.target.value); setMotif(null); }} data-planche-visite-niveau>
                {niveauxChoisis.map((n) => <option key={n.id} value={n.id} translate="no">{n.nom}</option>)}
              </select>
            </label>
            <label>
              {t("planche.visite.depart")}
              <select value={depart} disabled={!depart} onChange={(e) => { setDepartChoisi(e.target.value); setMotif(null); }} data-planche-visite-depart>
                {candidats.map((l) => <option key={l.id} value={l.id}>{nomLocal(l.id)}</option>)}
              </select>
            </label>
            {mode === "guidee" && (
              <label>
                {t("planche.visite.destination")}
                <select value={destination} disabled={!destination} onChange={(e) => { setDestinationChoisie(e.target.value); setMotif(null); }} data-planche-visite-destination>
                  {destinations.map((l) => <option key={l.id} value={l.id}>{nomLocal(l.id)}</option>)}
                </select>
              </label>
            )}
            <button type="button" onClick={demarrer} disabled={!depart || (mode === "guidee" && !destination)} data-planche-visite-demarrer>
              {picto("demarrer")}{t(mode === "libre" ? "planche.visite.entrer" : "planche.visite.demarrer")}
            </button>
          </>
        ) : (
          <>
            {localCourant && <p data-planche-visite-local={localCourant.id}>{nomNiveau(localCourant.niveau)} / {nomLocal(localCourant.id)}</p>}
            {session === "libre" ? (
              <>
                <div className="planche-visite-actions">
                  <button ref={commande} type="button" onClick={marcher(1)} disabled={interrompue} data-planche-visite-avancer>{picto("avancer")}{t("planche.visite.avancer")}</button>
                  <button type="button" onClick={marcher(-1)} disabled={interrompue} data-planche-visite-reculer>{picto("reculer")}{t("planche.visite.reculer")}</button>
                </div>
                {liaisonsVerticales.length > 0 && (
                  <div className="planche-visite-actions">
                    {liaisonsVerticales.map((l) => {
                      const autre = l.de === appui ? l.vers : l.de;
                      const arrivee = [...graphe.locaux, ...graphe.degagements].find((x) => x.id === autre);
                      return arrivee && <button key={l.id} type="button" disabled={interrompue} onClick={() => franchir(l.id)}>{nomNiveau(arrivee.niveau)}</button>;
                    })}
                  </div>
                )}
              </>
            ) : (
              <button ref={commande} type="button" disabled={terminee || interrompue} onClick={() => setPause((p) => !p)} data-planche-visite-pause aria-pressed={pause}>
                {picto(pause ? "demarrer" : "pause")}{t(pause ? "planche.visite.reprendre" : "planche.visite.pause")}
              </button>
            )}
          </>
        )}
        {!designer && (motif || motifInitial) && <p role="status" data-planche-visite-motif>{t((motif ?? motifInitial)!)}</p>}
      </section>
    </dialog>
  );
}
