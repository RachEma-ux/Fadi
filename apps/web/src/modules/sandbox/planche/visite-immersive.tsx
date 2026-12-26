import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import {
  ancreAuPoint, celluleLibre, construireGrapheVisite, contoursCellules, donneesPlanVisite, memeDessinAuxPoints, niveauxTries, pointsAffiches, rayonFace, texteDuSite, viser,
  type AncrePoint, type Modele, type ParcoursVisite,
} from "@parcours/sandbox-planche-model";
import {
  avancerVisite, commencerVisite, directionDegagee, franchirVisite, guiderVisite,
  type EtatImmersif, type MotifImmersif, type PointImmersif, type TrajetImmersif,
} from "../../../lib/moteur-3d/navigation-immersive";
import { avancerLecture, delta, directionLecture, norme, pointsGuide, somme, type CurseurLecture } from "../../../lib/moteur-3d/lecture-immersive";
import { t, type CleMessage } from "../messages";
import { Pictogramme } from "../pictogrammes/Pictogramme";
import { DesignerVisite } from "./designer-visite";
import type { NomOperation } from "./operations-langue";
import { MiniPlanVisite, PortesVisite, placesDesPortes, type AccesPiece, type PorteVisible } from "./mini-plan-visite";
import { PanneauPointsVisite } from "./points-visite-auteur";
import { PointsDansLaVue, TexteEtapeVisite } from "./points-visite-ecran";
import "./visite-immersive.css";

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
  /** Pixels de la zone ; `null` hors du champ. */
  versEcran(point: PointImmersif): { readonly x: number; readonly y: number } | null;
  /** Rien ne cache ce point depuis l'œil du visiteur. */
  degage(point: PointImmersif, porteur: number): boolean;
  /** Rayon de l'œil vers un pixel de la zone. */
  rayon(ecran: { readonly x: number; readonly y: number }): { readonly origine: PointImmersif; readonly direction: PointImmersif };
  /** Champ vertical de la vue, en degrés. */
  champ(): number;
  /** Même conversion pixel/mètre que l'outil Marcher. */
  deplacement(pixels: number): PointImmersif;
}

interface Props {
  readonly modele: Modele;
  readonly hote: HoteVisitePlanche;
  readonly onQuitter: () => void;
  /** Vrai : les points et les textes se lisent sans pouvoir être changés. */
  readonly lecture: boolean;
  /** Écrit les points dans le dessin, en un pas d'historique. */
  readonly appliquer: (modele: Modele, libelle: NomOperation) => void;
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
  escalier: "stairs-up",
  points: "info-circle",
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

/** Pas du clavier (px) quand les commandes de marche sont cachées. */
const HAUTEUR_COMMANDE = 44;
/** Hauteur, au-dessus du sol, du nom posé sur une porte (m). */
const HAUTEUR_NOM = 1.2;
/** Bas de la zone gardé aux commandes de marche et d'étage (px) : un nom de porte ne passe pas dessous. */
const RESERVE_BAS = 150;
const TELEPHONE = "(max-width: 760px)";

/** Déplacement (px) au-delà duquel un toucher tourne la vue au lieu de choisir un objet. */
const TOUCHER = 8;

const facteur = (p: PointImmersif, f: number): PointImmersif => ({ x: p.x * f, y: p.y * f, z: p.z * f });

/** Dessin où l'on marche : le même tant que seuls ses points de visite changent, pour ne pas interrompre la visite. */
function useDessinDeVisite(modele: Modele): Modele {
  const garde = useRef(modele);
  if (!memeDessinAuxPoints(garde.current, modele)) garde.current = modele;
  return garde.current;
}

export function VisiteImmersive({ modele: courantModele, hote, onQuitter, lecture: sansEcrire, appliquer, onEnregistrerParcours }: Props) {
  const modele = useDessinDeVisite(courantModele);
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
  const debut = useRef<{ readonly x: number; readonly y: number } | null>(null);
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
  const lecture = useRef<CurseurLecture & { appui: string; arrivee: EtatImmersif; reprendreLibre: boolean } | null>(null);
  const appuiAffiche = useRef("");
  const [position, setPosition] = useState<{ readonly sol: PointImmersif; readonly direction: PointImmersif } | null>(null);
  const suivi = useRef(0);
  const commande = useRef<HTMLButtonElement>(null);
  const [panneau, setPanneau] = useState(false);
  const [ouvert, setOuvert] = useState<number | null>(null);
  const [visee, setVisee] = useState<{ readonly choisir: (a: AncrePoint) => void } | null>(null);
  /** Rang de l'étape de la visite guidée ; `null` : visite libre. */
  const [etape, setEtape] = useState<number | null>(null);
  const points = useMemo(() => pointsAffiches(courantModele).map((p, rang) => ({ ...p, rang })), [courantModele]);
  const ditLeLieu = useMemo(() => texteDuSite(courantModele), [courantModele]);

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
    setEtape(null);
    setMotif("planche.visite.motif.revision");
  }, [graphe]);

  useEffect(() => {
    if (session) commande.current?.focus({ preventScroll: true });
  }, [session]);

  // Un bouton ou un panneau qui disparaît sous le foyer ne coupe pas le clavier.
  useEffect(() => {
    const d = dialog.current;
    if (session && d && d.ownerDocument.activeElement === d.ownerDocument.body) (commande.current ?? d).focus({ preventScroll: true });
  });

  // Un seuil ou une volée n'a pas de nom : le dernier sol connu reste affiché, un dégagement ne montre que son étage.
  const noterAppui = useCallback((id: string) => {
    if (appuiAffiche.current === id || ![...graphe.locaux, ...graphe.degagements].some((s) => s.id === id)) return;
    appuiAffiche.current = id;
    setAppui(id);
  }, [graphe]);

  /** Le plan et les noms des portes suivent la caméra, une fois par image au plus. */
  const suivre = useCallback(() => {
    const fenetre = hote.zone.ownerDocument.defaultView;
    if (!fenetre || suivi.current) return;
    suivi.current = fenetre.requestAnimationFrame(() => {
      suivi.current = 0;
      const sol = lecture.current?.sol ?? courant.current?.sol;
      if (sol) setPosition({ sol, direction: hote.direction() });
    });
  }, [hote]);
  useEffect(() => () => {
    hote.zone.ownerDocument.defaultView?.cancelAnimationFrame(suivi.current);
    suivi.current = 0;
  }, [hote]);
  useEffect(() => {
    const Observateur = (hote.zone.ownerDocument.defaultView as (Window & typeof globalThis) | null)?.ResizeObserver;
    if (!session || !Observateur) return;
    const observateur = new Observateur(suivre);
    observateur.observe(hote.zone);
    return () => observateur.disconnect();
  }, [hote, session, suivre]);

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
      const { direction, dernierPoint, arrivee } = avancerLecture(l, norme(hote.deplacement(pixels)), noterAppui);
      l.appui = (l.images[l.indice] ?? l.images.at(-1))?.appui ?? l.appui;
      const affichage = reduire.matches && !arrivee ? dernierPoint : l.sol;
      if (direction && affichage) hote.placer({ sol: affichage, direction, hauteurOeil: l.arrivee.hauteurOeil });
      suivre();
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
  }, [graphe, hote, interrompue, noterAppui, pause, session, suivre, terminee]);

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
      lecture.current = { images: pointsGuide(trajet.valeur), indice: 0, sol: etat.sol, appui: etat.appui, arrivee: trajet.valeur.arrivee, reprendreLibre: false };
    }
    const direction = (lecture.current && directionLecture(lecture.current)) || hote.deplacement(1);
    courant.current = etat;
    noterAppui(etat.appui);
    hote.placer({ sol: etat.sol, direction, hauteurOeil: etat.hauteurOeil });
    suivre();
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
    suivre();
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
    suivreTrajet(etat, trajet.valeur);
  };

  /** Le trajet se joue, puis la marche libre reprend à l'arrivée. */
  const suivreTrajet = (etat: EtatImmersif, trajet: TrajetImmersif) => {
    lecture.current = { images: pointsGuide(trajet), indice: 0, sol: etat.sol, appui: etat.appui, arrivee: trajet.arrivee, reprendreLibre: true };
    setMotif(null);
    setTerminee(false);
    setPause(false);
    setSession("guidee");
  };

  /** Où est le visiteur, même au milieu d'un trajet. */
  const ici = (): EtatImmersif | null => {
    const l = lecture.current;
    return l ? { ...l.arrivee, sol: l.sol, appui: l.appui } : courant.current;
  };
  // Le plan redemande les accès à chaque image : un calcul par pièce et par position.
  const accesConnus = useRef<{ cle: string; acces: AccesPiece } | null>(null);
  const acces = (local: string): AccesPiece => {
    const etat = ici();
    if (!etat || interrompue) return { aPied: t("planche.visite.motif.revision"), direct: t("planche.visite.motif.revision") };
    const cle = [local, etat.appui, etat.sol.x, etat.sol.y, etat.sol.z].join(" ");
    if (accesConnus.current?.cle !== cle) {
      const pied = guiderVisite(graphe, etat, local), direct = commencerVisite(graphe, local, etat.hauteurOeil);
      accesConnus.current = { cle, acces: { aPied: pied.ok || t(MOTIFS_VISITE[pied.motif]), direct: direct.ok || t(MOTIFS_VISITE[direct.motif]) } };
    }
    return accesConnus.current.acces;
  };
  const aller = (local: string, moyen: "aPied" | "direct") => {
    const etat = ici();
    if (!etat || interrompue) return;
    if (moyen === "aPied") {
      const trajet = guiderVisite(graphe, etat, local);
      if (trajet.ok) suivreTrajet(etat, trajet.valeur);
      else setMotif(MOTIFS_VISITE[trajet.motif]);
      return;
    }
    const arrivee = commencerVisite(graphe, local, etat.hauteurOeil);
    if (!arrivee.ok) {
      setMotif(MOTIFS_VISITE[arrivee.motif]);
      return;
    }
    lecture.current = null;
    courant.current = arrivee.valeur;
    noterAppui(local);
    hote.placer({ sol: arrivee.valeur.sol, direction: directionDegagee(arrivee.valeur), hauteurOeil: arrivee.valeur.hauteurOeil });
    suivre();
    setMotif(null);
    setTerminee(false);
    setPause(false);
    setSession("libre");
  };

  const etapes = points.filter((p) => p.point.nature === "etape" && p.local !== null && graphe.locaux.some((l) => l.id === p.local));
  const ouvrirEtape = (rang: number) => {
    const local = etapes[rang]?.local, etat = ici();
    if (!local || !etat || interrompue) return;
    setOuvert(null);
    setEtape(rang);
    // Déjà dans la pièce : on y reste, là où l'on est.
    if (!lecture.current && etat.appui === local) return;
    const a = acces(local);
    aller(local, a.aPied === true ? "aPied" : "direct");
  };
  const terminerEtapes = () => {
    setEtape(null);
    // En route entre deux étapes : le trajet s'achève, la marche libre reprend.
    setPause(false);
  };
  const ouvrirPanneau = () => {
    if (session !== "libre" || interrompue) return;
    setOuvert(null);
    setEtape(null);
    setPanneau(true);
  };
  const fermerPanneau = () => {
    setPanneau(false);
    setVisee(null);
  };
  const viserObjet = (signal: AbortSignal) => new Promise<AncrePoint | null>((rendre) => {
    signal.addEventListener("abort", () => {
      setVisee(null);
      rendre(null);
    }, { once: true });
    setVisee({ choisir: (a) => {
      setVisee(null);
      rendre(a);
    } });
  });
  /** Prend l'objet sous ce pixel ; une surface libre, qui peut disparaître au premier trait, ne porte pas de point. */
  const prendre = (ecran: { readonly x: number; readonly y: number }) => {
    const rayon = hote.rayon(ecran);
    const el = viser(modele, rayon, 0, () => false, hote.etatTravaux);
    const objet = el?.chemin[0], distance = el?.genre === "face" ? rayonFace(rayon, el) : null;
    const ancre = objet && distance !== null ? ancreAuPoint(modele, objet, somme(rayon.origine, facteur(rayon.direction, distance))) : null;
    if (ancre) visee?.choisir(ancre);
  };
  const annuler = () => {
    if (panneau) fermerPanneau();
    else if (etape !== null) terminerEtapes();
    else onQuitter();
  };

  const clavier = (e: KeyboardEvent<HTMLDialogElement>) => {
    e.stopPropagation();
    if (e.key === "Escape" && !e.defaultPrevented) {
      // Prise ici : un second Échap sans autre geste ferme la fenêtre du navigateur sans passer par `cancel`.
      e.preventDefault();
      if (session) annuler();
      else quitter("echap");
      return;
    }
    const cible = e.target as Element | null;
    if (cible?.closest?.("input, select, textarea")) return;
    const lettre = e.ctrlKey || e.altKey || e.metaKey || e.repeat ? "" : e.key.toLowerCase();
    if (session && lettre === "i") {
      e.preventDefault();
      return panneau ? fermerPanneau() : ouvrirPanneau();
    }
    if (session && lettre === "g" && !panneau && etapes.length) {
      e.preventDefault();
      return etape === null ? ouvrirEtape(0) : terminerEtapes();
    }
    if (visee && e.key === "Enter" && !cible?.closest?.("button")) {
      e.preventDefault();
      return prendre({ x: hote.zone.clientWidth / 2, y: hote.zone.clientHeight / 2 });
    }
    if (panneau && !visee) return;
    if (session !== "libre" || interrompue || !(e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight")) return;
    const hauteur = commande.current?.getBoundingClientRect().height ?? HAUTEUR_COMMANDE;
    e.preventDefault();
    if (e.key === "ArrowUp" || e.key === "ArrowDown") deplacer(e.key === "ArrowUp" ? hauteur : -hauteur);
    else {
      hote.regarder(e.key === "ArrowRight" ? hauteur : -hauteur, 0);
      suivre();
    }
  };
  const tourner = (e: PointerEvent<HTMLDivElement>) => {
    if (session !== "libre" || interrompue || geste.current?.id !== e.pointerId) return;
    hote.regarder(e.clientX - geste.current.x, e.clientY - geste.current.y);
    suivre();
    geste.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const marcher = (sens: number) => (e: MouseEvent<HTMLButtonElement>) => deplacer(sens * e.currentTarget.getBoundingClientRect().height);
  const localCourant = graphe.locaux.find((l) => l.id === appui);
  const liaisonsVerticales = graphe.liaisons.filter((l) => (l.genre === "escalier" || l.genre === "rampe") && (l.de === appui || l.vers === appui));
  const motifInitial = !session && !depart
    ? MOTIFS_MODELE[graphe.indisponibilites.find((x) => x.genre === "local")?.motif ?? "contour-indisponible"]
    : !session && mode === "guidee" && !destination ? MOTIFS_VISITE["destination-inaccessible"] : null;

  const enSession = session !== null;
  const plan = useMemo(() => {
    if (!enSession) return null;
    const nom = (id: string) => modele.annotations?.locaux?.[id]?.nom ?? "";
    // Les dégagements d'un étage se dessinent ensemble, sous le premier d'entre eux.
    const premiers = new Map(graphe.degagements.map((d) => [d.niveau, d.id] as const).reverse());
    const grilles = new Map(premiers.size ? graphe.grilles().map((g) => [g.niveau, g.grille] as const) : []);
    const contours = (id: string) => {
      const niveau = graphe.degagements.find((d) => d.id === id)?.niveau, grille = niveau === undefined ? undefined : grilles.get(niveau);
      return grille && premiers.get(niveau!) === id ? contoursCellules(grille, (i) => grille.sol[i] === 1 && celluleLibre(grille, i)) : [];
    };
    return donneesPlanVisite(graphe, niveaux.map(({ id, nom: n }, i) => ({ id, nom: n, rang: niveaux.length - i })), nom, contours);
  }, [enSession, graphe, modele, niveaux]);
  const niveauCourant = localCourant?.niveau ?? graphe.degagements.find((d) => d.id === appui)?.niveau;
  const zone = { largeur: hote.zone.clientWidth, hauteur: hote.zone.clientHeight };
  const portes = session !== "libre" || interrompue || !position || visee || panneau ? [] : graphe.liaisons.flatMap((l): PorteVisible[] => {
    if (l.genre !== "baie" || (l.de !== appui && l.vers !== appui)) return [];
    const derriere = graphe.locaux.find((x) => x.id === (l.de === appui ? l.vers : l.de));
    const debut = l.chemin[0], fin = l.chemin.at(-1);
    if (!derriere || !debut || !fin) return [];
    const point = { ...facteur(somme(debut, fin), 1 / 2), z: debut.z + HAUTEUR_NOM };
    const p = hote.versEcran(point);
    if (!p || p.x < 0 || p.y < 0 || p.x > zone.largeur || p.y > zone.hauteur) return [];
    if (graphe.obstacle({ ...position.sol, z: position.sol.z + hote.hauteurOeil }, point) !== null) return [];
    return [{ passage: l.id, local: derriere.id, nom: nomLocal(derriere.id), x: p.x, y: Math.min(p.y, zone.hauteur - RESERVE_BAS), distance: norme(delta(position.sol, debut)) }];
  });
  const pointsIci = points.filter((p) => (localCourant ? p.local === localCourant.id : p.local === null && p.niveau === niveauCourant));
  const ouvertIci = pointsIci.find((p) => p.rang === ouvert);
  const regarderVers = (direction: PointImmersif) => {
    const sol = lecture.current?.sol ?? courant.current?.sol;
    if (!sol) return;
    hote.placer({ sol, hauteurOeil: hote.hauteurOeil, direction });
    suivre();
  };
  const telephone = hote.zone.ownerDocument.defaultView?.matchMedia(TELEPHONE).matches ?? false;

  if (session) return (
    <dialog ref={dialog} className="planche-visite-immersive planche-visite-en-cours" tabIndex={-1} aria-labelledby={titre} data-planche-visite={session}
      onCancel={(e) => { e.preventDefault(); annuler(); }} onKeyDown={clavier}>
      <h3 id={titre} className="planche-visite-titre">{t("commande.visite-virtuelle")}</h3>
      {session === "libre" && (
        <div className="planche-visite-rotation" aria-hidden="true"
          onPointerDown={(e) => {
            if (interrompue || e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            geste.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
            debut.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerMove={tourner}
          onPointerUp={(e) => {
            if (!visee || !debut.current || Math.hypot(e.clientX - debut.current.x, e.clientY - debut.current.y) > TOUCHER) return;
            const cadre = hote.zone.getBoundingClientRect();
            prendre({ x: e.clientX - cadre.x, y: e.clientY - cadre.y });
          }}
          onLostPointerCapture={() => { geste.current = null; }} />
      )}
      <PortesVisite portes={portes} largeurZone={zone.largeur} telephone={telephone} onAller={(p) => aller(p.local, "aPied")} />
      {niveauCourant && (!panneau || visee) && (
        <p className="planche-visite-lieu" translate="no" data-planche-visite-local={localCourant?.id}>
          <span>{nomNiveau(niveauCourant)}</span>{localCourant && <b>{nomLocal(localCourant.id)}</b>}
        </p>
      )}
      {!panneau && !(telephone && ouvertIci) && (
        <div className="planche-visite-outils">
          <button type="button" disabled={session !== "libre" || interrompue} aria-keyshortcuts="I" aria-label={t("planche.visite.points.ouvrir")} title={t("planche.visite.points.ouvrir")} onClick={ouvrirPanneau} data-planche-visite-points>{picto("points")}</button>
          {etapes.length > 0 && <button type="button" disabled={interrompue} aria-pressed={etape !== null} aria-keyshortcuts="G" aria-label={t("planche.visite.points.guidee")} title={t("planche.visite.points.guidee")} onClick={() => (etape === null ? ouvrirEtape(0) : terminerEtapes())} data-planche-visite-etapes>{picto("guidee")}</button>}
        </div>
      )}
      {position && !interrompue && !panneau && etape === null && (
        <PointsDansLaVue points={pointsIci} reserves={placesDesPortes(portes, zone.largeur, telephone)} oeil={{ ...position.sol, z: position.sol.z + hote.hauteurOeil }} regard={hote} zone={zone} telephone={telephone} ton="sombre" ouvert={ouvert} onOuvrir={setOuvert} onRegarder={regarderVers} />
      )}
      {etape !== null && etapes[etape] && (
        <TexteEtapeVisite point={etapes[etape].point} numero={etape + 1} total={etapes.length} ton="sombre" enPause={session === "guidee" ? pause : null}
          onPause={() => setPause((p) => !p)} onAller={(sens) => ouvrirEtape(etape + sens)} onTerminer={terminerEtapes} />
      )}
      {visee && <span className="planche-visite-mire" aria-hidden="true" />}
      {panneau && <PanneauPointsVisite modele={courantModele} lecture={sansEcrire} localCourant={localCourant?.id ?? null} ditLeLieu={ditLeLieu} appliquer={appliquer} viser={viserObjet} onFermer={fermerPanneau} />}
      {etape === null && !panneau && !(telephone && ouvertIci) && <div className="planche-visite-bas">
        {motif && <p role="status" data-planche-visite-motif>{t(motif)}</p>}
        {session === "libre" && liaisonsVerticales.length > 0 && (
          <div className="planche-visite-etages">
            {liaisonsVerticales.map((l) => {
              const autre = l.de === appui ? l.vers : l.de;
              const arrivee = [...graphe.locaux, ...graphe.degagements].find((x) => x.id === autre);
              return arrivee && <button key={l.id} type="button" disabled={interrompue} onClick={() => franchir(l.id)}>{picto("escalier")}{nomNiveau(arrivee.niveau)}</button>;
            })}
          </div>
        )}
        <div className="planche-visite-marche">
          {session === "libre" ? (
            <>
              <button ref={commande} type="button" onClick={marcher(1)} disabled={interrompue} data-planche-visite-avancer>{picto("avancer")}{t("planche.visite.avancer")}</button>
              <button type="button" onClick={marcher(-1)} disabled={interrompue} data-planche-visite-reculer>{picto("reculer")}{t("planche.visite.reculer")}</button>
            </>
          ) : (
            <button ref={commande} type="button" disabled={terminee || interrompue} onClick={() => setPause((p) => !p)} data-planche-visite-pause aria-pressed={pause}>
              {picto(pause ? "demarrer" : "pause")}{t(pause ? "planche.visite.reprendre" : "planche.visite.pause")}
            </button>
          )}
          <button type="button" className="est-quitter" onClick={onQuitter} aria-label={t("planche.visite.quitter")} title={t("planche.visite.quitter")} data-planche-visite-quitter>{picto("quitter")}<span>{t("planche.visite.quitter")}</span></button>
        </div>
      </div>}
      {plan && position && niveauCourant && !panneau && ouvertIci === undefined && (
        <MiniPlanVisite donnees={plan} visiteur={{ x: position.sol.x, y: position.sol.y, niveau: niveauCourant, direction: position.direction }} local={localCourant?.id ?? null} acces={acces} onOuvrir={() => setEtape(null)} onAller={(local, moyen) => { setEtape(null); aller(local, moyen); }} />
      )}
    </dialog>
  );

  return (
    <dialog ref={dialog} className="planche-visite-immersive" aria-labelledby={titre} data-planche-visite={designer ? "parcours" : "preparation"}
      onCancel={(e) => { e.preventDefault(); quitter("echap"); }} onKeyDown={clavier}>
      <section className="planche-visite-panneau">
        <header>
          <h3 id={titre}>{t(apercu ? "planche.visite.designer.titre-apercu" : designer ? "planche.visite.designer.preparer" : "commande.visite-virtuelle")}</h3>
          <button ref={fermer} type="button" onClick={() => quitter("quitter")} data-planche-visite-quitter>{picto("quitter")}{t("planche.visite.quitter")}</button>
        </header>
        {designer ? (
          <DesignerVisite modele={courantModele} graphe={graphe} niveaux={niveaux} hote={hote} motifs={MOTIFS_VISITE}
            motifVide={graphe.locaux.length ? null : Object.keys(modele.annotations?.locaux ?? {}).length ? motifInitial : "planche.visite.designer.sans-local"}
            onApercu={setApercu} onQuitter={onQuitter} sortie={sortieDesigner} onEnregistrer={onEnregistrerParcours} onAnnuler={() => {
              retourDesigner.current = true;
              setDesigner(false);
            }} />
        ) : (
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
                {candidats.map((l) => <option key={l.id} value={l.id} translate="no">{nomLocal(l.id)}</option>)}
              </select>
            </label>
            {mode === "guidee" && (
              <label>
                {t("planche.visite.destination")}
                <select value={destination} disabled={!destination} onChange={(e) => { setDestinationChoisie(e.target.value); setMotif(null); }} data-planche-visite-destination>
                  {destinations.map((l) => <option key={l.id} value={l.id} translate="no">{nomLocal(l.id)}</option>)}
                </select>
              </label>
            )}
            <button type="button" onClick={demarrer} disabled={!depart || (mode === "guidee" && !destination)} data-planche-visite-demarrer>
              {picto("demarrer")}{t(mode === "libre" ? "planche.visite.entrer" : "planche.visite.demarrer")}
            </button>
          </>
        )}
        {!designer && (motif || motifInitial) && <p role="status" data-planche-visite-motif>{t((motif ?? motifInitial)!)}</p>}
      </section>
    </dialog>
  );
}
